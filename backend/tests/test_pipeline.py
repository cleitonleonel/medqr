"""Ida e volta: dados → JSON → GZIP → Base64 → QR → leitura → JSON original."""
import json

import pytest

from app.services import compression_service as cs
from app.services import crypto_service
from app.services import qr_service as q
from tests.conftest import SAMPLE

FIXED = "2026-12-03"


def test_minify_removes_empty_but_keeps_zero_false():
    assert cs.minify({"a": "", "b": None, "c": [], "d": {}, "e": 0, "f": False, "g": [None, "x"]}) == {"e": 0, "f": False, "g": ["x"]}


def test_gzip_header_and_determinism():
    gz = cs.gzip_compress(b"abc" * 100)
    assert gz[:2] == b"\x1f\x8b" and gz == cs.gzip_compress(b"abc" * 100)
    assert cs.gzip_decompress(gz) == b"abc" * 100


def test_gzip_rejects_garbage_and_bombs():
    with pytest.raises(cs.CompressionError):
        cs.gzip_decompress(b"not gzip")
    with pytest.raises(cs.CompressionError):
        cs.gzip_decompress(cs.gzip_compress(b"0" * (cs.MAX_DECOMPRESSED_BYTES + 10)))


def test_base64_urlsafe_roundtrip_and_alphabet():
    data = bytes(range(256)) * 3
    enc = cs.b64u_encode(data)
    assert "+" not in enc and "/" not in enc and "=" not in enc
    assert cs.b64u_decode(enc) == data
    with pytest.raises(cs.CompressionError):
        cs.b64u_decode("abc+/=")


def test_payload_excludes_cpf_address_photo_and_empty_fields():
    d = {**SAMPLE, "personal": {**SAMPLE["personal"], "cpf": "52998224725", "address": "Rua X"}}
    p = q.build_payload(d, FIXED)
    flat = json.dumps(p, ensure_ascii=False)
    assert "52998224725" not in flat and "Rua X" not in flat
    assert p["person"]["blood_type"] == "O+" and p["version"] == 1 and p["type"] == "medical_id"
    assert "professionals" in p and "food_allergies" not in p["medical"]


def test_full_roundtrip_through_qr_image():
    s = q.build_qr_set(SAMPLE, passphrase=None, allow_fragments=False, ecc="M", max_chars=900, issued_at=FIXED)
    assert len(s.texts) == 1 and s.texts[0].startswith("MQ1.G.")
    texts = q.decode_qr_image(s.pngs[0])
    payload, warnings = q.reassemble(texts)
    assert payload == q.build_payload(SAMPLE, FIXED) and warnings == []
    assert payload["additional_info"].endswith("日本語") and payload["person"]["name"] == "José da Conceição Ñandú"


def test_encrypted_roundtrip_and_wrong_password():
    s = q.build_qr_set(SAMPLE, passphrase="senha-forte-1", allow_fragments=False, ecc="M", max_chars=900, issued_at=FIXED)
    assert s.encrypted and s.texts[0].startswith("MQ1.E.")
    texts = q.decode_qr_image(s.pngs[0])
    assert q.reassemble(texts, "senha-forte-1")[0] == q.build_payload(SAMPLE, FIXED)
    with pytest.raises(crypto_service.DecryptionError):
        q.reassemble(texts, "senha-errada-9")
    with pytest.raises(q.QRFormatError):
        q.reassemble(texts)
    assert "senha-forte-1" not in s.texts[0]


def _big():
    import copy
    import random
    d = copy.deepcopy(SAMPLE)
    rnd = random.Random(7)
    d["medical"]["surgeries"] = ["".join(rnd.choice("abcdefghijklmnopqrstuvwxyz ") for _ in range(120)) for _ in range(40)]
    return d


def test_too_large_requires_fragments():
    with pytest.raises(q.PayloadTooLarge) as e:
        q.build_qr_set(_big(), passphrase=None, allow_fragments=False, ecc="M", max_chars=900)
    assert e.value.fragments_needed >= 2


def test_fragments_reassemble_in_any_order_and_detect_problems():
    d = _big()
    s = q.build_qr_set(d, passphrase=None, allow_fragments=True, ecc="M", max_chars=900, issued_at=FIXED)
    assert len(s.texts) >= 2
    scanned = [q.decode_qr_image(png)[0] for png in s.pngs]
    assert all(len(t) <= 900 for t in scanned)
    payload, _ = q.reassemble(list(reversed(scanned)) + scanned[:1])  # fora de ordem + duplicado
    assert payload == q.build_payload(d, FIXED)
    with pytest.raises(q.QRFormatError, match="Faltam"):
        q.reassemble(scanned[:-1])
    other = q.build_qr_set({**d, "additional_info": "outro"}, passphrase=None, allow_fragments=True, ecc="M", max_chars=900).texts
    with pytest.raises(q.QRFormatError):
        q.reassemble([scanned[0], other[1]])
    f = scanned[0]
    corrupted = f[:-3] + ("AAA" if not f.endswith("AAA") else "BBB")
    with pytest.raises(q.QRFormatError):
        q.reassemble([corrupted] + scanned[1:])


def test_version_compatibility():
    base = q.build_payload(SAMPLE, FIXED)
    # campos desconhecidos de uma versão futura são tolerados, com aviso
    future = {**base, "version": 2, "novo_campo": {"x": 1}}
    p, w = q.validate_payload(future)
    assert p["novo_campo"] == {"x": 1} and w
    for bad in ({**base, "version": None}, {**base, "type": "outro"}, {**base, "person": {}}, [1], {**base, "medications": "x"}):
        with pytest.raises(q.QRFormatError):
            q.validate_payload(bad)
    assert q.validate_payload({**base, "extra": 1})[1] == []


def test_foreign_qr_is_rejected():
    for t in ("https://example.com", "MQ9.G.abcdef.1.1.xx", "MQ1.X.abcdef.1.1.xx", "MQ1.G.abcdef.3.2.xx"):
        with pytest.raises(q.QRFormatError):
            q.reassemble([t])


def test_reading_requires_no_network(monkeypatch):
    """Decodificar não pode abrir sockets (simula ausência de internet)."""
    import socket

    s = q.build_qr_set(SAMPLE, passphrase=None, allow_fragments=False, ecc="M", max_chars=900, issued_at=FIXED)

    def boom(*a, **k):
        raise AssertionError("tentativa de acesso à rede")

    monkeypatch.setattr(socket.socket, "connect", boom)
    assert q.reassemble(q.decode_qr_image(s.pngs[0]))[0]["person"]["name"].startswith("José")

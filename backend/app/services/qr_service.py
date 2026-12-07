"""Payload médico versionado, envelope textual, fragmentação e renderização de QR Code.

Envelope:  MQ1.<modo>.<gid>.<idx>.<total>.<dados-base64url>
  modo  G = GZIP | E = GZIP + AES-256-GCM
  gid   6 hex do SHA-256 do corpo completo (agrupa e valida fragmentos)
"""
import hashlib
import io
import json
from dataclasses import dataclass
from datetime import date

import qrcode
from qrcode.constants import ERROR_CORRECT_L, ERROR_CORRECT_M, ERROR_CORRECT_Q
from qrcode.exceptions import DataOverflowError

from app.services import compression_service as cs
from app.services import crypto_service

FORMAT_ID = "MQ"
ENVELOPE_VERSION = 1
PREFIX = f"{FORMAT_ID}{ENVELOPE_VERSION}"
PAYLOAD_VERSION = 1  # versão máxima do esquema suportada por este código
PAYLOAD_TYPE = "medical_id"
ECC = {"L": ERROR_CORRECT_L, "M": ERROR_CORRECT_M, "Q": ERROR_CORRECT_Q}

MEDICAL_KEYS = [
    "drug_allergies", "food_allergies", "drug_intolerances", "chronic_diseases",
    "neurological_conditions", "cardiovascular_conditions", "respiratory_conditions",
    "surgeries", "hospitalizations", "seizures", "other_conditions",
    "vaccines", "organ_donor", "advance_directives",
]


class QRFormatError(ValueError):
    pass


class PayloadTooLarge(Exception):
    def __init__(self, chars: int, max_chars: int, fragments_needed: int):
        super().__init__(f"Payload com {chars} caracteres excede {max_chars} por QR Code.")
        self.chars, self.max_chars, self.fragments_needed = chars, max_chars, fragments_needed


# ---------------------------------------------------------------- payload
def build_payload(
    data: dict,
    issued_at: str | None = None,
    exclude_sections: set[str] | None = None,
) -> dict:
    """Converte o cadastro completo no payload médico enxuto.

    Por privacidade/minimização, CPF, endereço e foto NÃO entram no QR Code.
    """
    excluded = exclude_sections or set()
    p, m = data["personal"], data.get("medical") or {}
    medical_dict = {
        k: m.get(k)
        for k in MEDICAL_KEYS
        if not (k == "vaccines" and "vaccines" in excluded)
    }
    payload = {
        "version": PAYLOAD_VERSION,
        "type": PAYLOAD_TYPE,
        "issued_at": issued_at or date.today().isoformat(),
        "person": {
            "name": p["full_name"],
            "birth_date": p.get("birth_date"),
            "sex": p.get("sex"),
            "blood_type": f"{m.get('blood_type') or ''}{m.get('rh_factor') or ''}",
            "phone": p.get("phone"),
            "city": p.get("city"),
            "state": p.get("state"),
            "notes": None if "additional_info" in excluded else p.get("notes"),
        },
        "medical": medical_dict,
        "medications": [] if "medications" in excluded else (data.get("medications") or []),
        "emergency_contacts": data.get("emergency_contacts") or [],
        "professionals": [] if "professionals" in excluded else (data.get("professionals") or []),
        "additional_info": None if "additional_info" in excluded else data.get("additional_info"),
    }
    return cs.minify(payload)


def validate_payload(payload: object) -> tuple[dict, list[str]]:
    """Valida a estrutura e devolve (payload, avisos). Tolera campos desconhecidos."""
    if not isinstance(payload, dict):
        raise QRFormatError("Payload não é um objeto JSON.")
    if payload.get("type") != PAYLOAD_TYPE:
        raise QRFormatError("Tipo de payload desconhecido.")
    version = payload.get("version")
    if not isinstance(version, int) or version < 1:
        raise QRFormatError("Versão do payload ausente ou inválida.")
    warnings: list[str] = []
    if version > PAYLOAD_VERSION:
        warnings.append(
            f"Payload na versão {version}; este leitor suporta até a {PAYLOAD_VERSION}. "
            "Alguns campos podem não ser exibidos."
        )
    person = payload.get("person")
    if not isinstance(person, dict) or not isinstance(person.get("name"), str) or not person["name"]:
        raise QRFormatError("Payload sem nome da pessoa.")
    for key in ("medications", "emergency_contacts", "professionals"):
        if key in payload and not isinstance(payload[key], list):
            raise QRFormatError(f"Campo '{key}' inválido.")
    return payload, warnings


# ---------------------------------------------------------------- encode
@dataclass
class Encoded:
    mode: str
    body: str
    raw_json_bytes: int
    gzip_bytes: int


def encode_payload(payload: dict, passphrase: str | None = None) -> Encoded:
    raw = cs.to_json_bytes(payload)
    gz = cs.gzip_compress(raw)
    if passphrase:
        blob = crypto_service.encrypt(gz, passphrase, aad=f"{PREFIX}.E".encode())
        return Encoded("E", cs.b64u_encode(blob), len(raw), len(gz))
    return Encoded("G", cs.b64u_encode(gz), len(raw), len(gz))


def _gid(mode: str, body: str) -> str:
    return hashlib.sha256(f"{mode}.{body}".encode()).hexdigest()[:6]


def _header(mode: str, gid: str, idx: int, total: int) -> str:
    return f"{PREFIX}.{mode}.{gid}.{idx}.{total}."


def _url_prefix(reader_url: str | None) -> str:
    if not reader_url:
        return ""
    cleaned = reader_url.strip().rstrip("#")
    return f"{cleaned}#" if cleaned else ""


def extract_envelope(text: str) -> str:
    """Extrai o envelope MQ1 de texto puro, #MQ1... ou URL https://.../ler#MQ1..."""
    s = text.strip()
    if "#" in s:
        _, frag = s.split("#", 1)
        if frag.startswith(FORMAT_ID):
            return frag.strip()
    return s


def split_fragments(enc: Encoded, max_chars: int, reader_url: str | None = None) -> list[str]:
    gid = _gid(enc.mode, enc.body)
    prefix = _url_prefix(reader_url)
    single = prefix + _header(enc.mode, gid, 1, 1) + enc.body
    if len(single) <= max_chars:
        return [single]
    size = max_chars - len(prefix) - len(_header(enc.mode, gid, 99, 99))
    if size < 100:
        raise ValueError("max_chars muito pequeno.")
    chunks = [enc.body[i : i + size] for i in range(0, len(enc.body), size)]
    return [prefix + _header(enc.mode, gid, i + 1, len(chunks)) + c for i, c in enumerate(chunks)]


def payload_chars(enc: Encoded, reader_url: str | None = None) -> int:
    return len(_url_prefix(reader_url)) + len(_header(enc.mode, "000000", 1, 1)) + len(enc.body)


# ---------------------------------------------------------------- decode
@dataclass
class Fragment:
    mode: str
    gid: str
    idx: int
    total: int
    chunk: str


def parse_fragment(text: str) -> Fragment:
    parts = extract_envelope(text).split(".", 5)
    if len(parts) != 6 or not parts[0].startswith(FORMAT_ID):
        raise QRFormatError("Este QR Code não é uma identificação médica MedQR.")
    if parts[0] != PREFIX:
        raise QRFormatError(f"Versão de envelope não suportada: {parts[0]}.")
    mode, gid, idx_s, total_s, chunk = parts[1:]
    if mode not in ("G", "E"):
        raise QRFormatError("Modo de codificação desconhecido.")
    try:
        idx, total = int(idx_s), int(total_s)
    except ValueError as e:
        raise QRFormatError("Cabeçalho de fragmento inválido.") from e
    if not (1 <= idx <= total <= 99):
        raise QRFormatError("Numeração de fragmento inválida.")
    return Fragment(mode, gid, idx, total, chunk)


def reassemble(texts: list[str], passphrase: str | None = None) -> tuple[dict, list[str]]:
    frags = [parse_fragment(t) for t in texts]
    first = frags[0]
    if any((f.gid, f.mode, f.total) != (first.gid, first.mode, first.total) for f in frags):
        raise QRFormatError("Os QR Codes pertencem a cadastros/emissões diferentes.")
    by_idx = {f.idx: f.chunk for f in frags}
    missing = [i for i in range(1, first.total + 1) if i not in by_idx]
    if missing:
        raise QRFormatError(f"Faltam fragmentos: {', '.join(map(str, missing))} de {first.total}.")
    body = "".join(by_idx[i] for i in range(1, first.total + 1))
    if _gid(first.mode, body) != first.gid:
        raise QRFormatError("Dados corrompidos: a verificação de integridade falhou.")
    blob = cs.b64u_decode(body)
    if first.mode == "E":
        if not passphrase:
            raise QRFormatError("Este QR Code é criptografado: informe a senha.")
        blob = crypto_service.decrypt(blob, passphrase, aad=f"{PREFIX}.E".encode())
    try:
        payload = json.loads(cs.gzip_decompress(blob).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise QRFormatError("Conteúdo descompactado não é JSON válido.") from e
    return validate_payload(payload)


# ---------------------------------------------------------------- render
def render_qr_png(text: str, ecc: str = "M", box_size: int = 10, border: int = 4) -> tuple[bytes, int]:
    qr = qrcode.QRCode(version=None, error_correction=ECC[ecc], box_size=box_size, border=border)
    qr.add_data(text)
    try:
        qr.make(fit=True)
    except (DataOverflowError, ValueError) as e:
        raise PayloadTooLarge(len(text), 0, 0) from e
    img = qr.make_image(fill_color="black", back_color="white").convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue(), qr.version


@dataclass
class QRSet:
    texts: list[str]
    pngs: list[bytes]
    versions: list[int]
    encrypted: bool
    payload_chars: int
    raw_json_bytes: int
    gzip_bytes: int


def build_qr_set(
    data: dict,
    *,
    passphrase: str | None,
    allow_fragments: bool,
    ecc: str,
    max_chars: int,
    issued_at: str | None = None,
    reader_url: str | None = None,
    exclude_sections: set[str] | None = None,
) -> QRSet:
    payload = build_payload(data, issued_at, exclude_sections=exclude_sections)
    enc = encode_payload(payload, passphrase)
    texts = split_fragments(enc, max_chars, reader_url=reader_url)
    if len(texts) > 1 and not allow_fragments:
        raise PayloadTooLarge(payload_chars(enc, reader_url=reader_url), max_chars, len(texts))
    pngs, versions = [], []
    for t in texts:
        png, v = render_qr_png(t, ecc)
        pngs.append(png)
        versions.append(v)
    return QRSet(
        texts, pngs, versions, enc.mode == "E", payload_chars(enc, reader_url=reader_url), enc.raw_json_bytes, enc.gzip_bytes
    )


def decode_qr_image(image_bytes: bytes) -> list[str]:
    """Lê QR Codes de uma imagem (usado no endpoint complementar e nos testes)."""
    import zxingcpp
    from PIL import Image

    Image.MAX_IMAGE_PIXELS = 25_000_000
    try:
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    except Image.DecompressionBombError as e:
        raise ValueError("Imagem excede dimensões permitidas.") from e
    return [r.text for r in zxingcpp.read_barcodes(img) if r.text]

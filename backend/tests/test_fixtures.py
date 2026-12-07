"""Garante que as fixtures compartilhadas com o frontend continuam decodificando."""
import json
from pathlib import Path

from app.services import qr_service as q

FX = Path(__file__).resolve().parents[2] / "shared" / "fixtures"


def test_shared_fixtures_decode():
    payload = json.loads((FX / "sample_payload.json").read_text())
    person = json.loads((FX / "sample_person.json").read_text())
    assert q.build_payload(person, payload["issued_at"]) == payload
    assert q.reassemble([(FX / "sample_qr.txt").read_text()])[0] == payload
    assert q.reassemble([(FX / "sample_qr_encrypted.txt").read_text()], "senha-forte-1")[0] == payload
    frags = json.loads((FX / "sample_qr_fragments.json").read_text())
    big = json.loads((FX / "sample_person_large.json").read_text())
    assert q.reassemble(frags)[0] == q.build_payload(big, payload["issued_at"])

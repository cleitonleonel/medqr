"""Assinatura digital offline Ed25519 para autenticidade de QR Codes MedQR (MQ1)."""
from __future__ import annotations

import base64
import json
from typing import Any, Literal

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat, PublicFormat

from app.core.config import get_settings

SignatureStatus = Literal["verified", "invalid", "unsigned"]


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode((text + pad).encode("ascii"))


def canonical_payload_bytes(payload: dict[str, Any]) -> bytes:
    """Serialização determinística (chaves ordenadas recursivamente, sem _sig) em UTF-8."""
    clean = {k: v for k, v in payload.items() if k != "_sig"}
    return json.dumps(clean, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def generate_ed25519_keypair() -> tuple[str, str]:
    """Gera par de chaves Ed25519 (privada_b64u, publica_b64u) com 32 bytes cada."""
    priv = Ed25519PrivateKey.generate()
    priv_raw = priv.private_bytes(Encoding.Raw, PrivateFormat.Raw, NoEncryption())
    pub_raw = priv.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
    return _b64u_encode(priv_raw), _b64u_encode(pub_raw)


def public_key_from_private(priv_b64u: str) -> str:
    priv = Ed25519PrivateKey.from_private_bytes(_b64u_decode(priv_b64u.strip()))
    return _b64u_encode(priv.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw))


def sign_payload(payload: dict[str, Any], priv_b64u: str | None = None, kid: str | None = None) -> dict[str, Any]:
    """Assina o payload médico com Ed25519 se a chave privada estiver disponível."""
    s = get_settings()
    key_str = priv_b64u if priv_b64u is not None else s.signing_private_key
    if not key_str or not key_str.strip():
        return payload
    key_id = kid or s.signing_key_id or "v1"
    priv = Ed25519PrivateKey.from_private_bytes(_b64u_decode(key_str.strip()))
    sig = priv.sign(canonical_payload_bytes(payload))
    signed = dict(payload)
    signed["_sig"] = {"alg": "Ed25519", "kid": key_id, "val": _b64u_encode(sig)}
    return signed


def verify_payload_signature(payload: dict[str, Any], pub_b64u: str | None = None) -> SignatureStatus:
    """Verifica a assinatura Ed25519 do payload. Retorna 'verified', 'invalid' ou 'unsigned'."""
    sig_obj = payload.get("_sig")
    if not isinstance(sig_obj, dict) or not sig_obj.get("val"):
        return "unsigned"
    if sig_obj.get("alg") != "Ed25519":
        return "invalid"

    key_str = pub_b64u
    if not key_str:
        priv = get_settings().signing_private_key
        if priv and priv.strip():
            key_str = public_key_from_private(priv)
    if not key_str:
        return "unsigned"

    try:
        pub = Ed25519PublicKey.from_public_bytes(_b64u_decode(key_str.strip()))
        sig_bytes = _b64u_decode(str(sig_obj["val"]))
        pub.verify(sig_bytes, canonical_payload_bytes(payload))
        return "verified"
    except (InvalidSignature, ValueError, TypeError):
        return "invalid"

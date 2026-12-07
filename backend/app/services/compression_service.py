"""Serialização, compressão GZIP e Base64 URL-safe (sem padding)."""
import base64
import binascii
import json
import re
import zlib
from typing import Any

MAX_DECOMPRESSED_BYTES = 2_000_000  # proteção contra "gzip bomb"
_B64U_RE = re.compile(r"^[A-Za-z0-9_-]*$")


class CompressionError(ValueError):
    pass


def minify(obj: Any) -> Any:
    """Remove None, '', [] e {} recursivamente (preserva 0 e False)."""
    if isinstance(obj, dict):
        out = {k: minify(v) for k, v in obj.items()}
        return {k: v for k, v in out.items() if v not in (None, "", [], {})}
    if isinstance(obj, list):
        out = [minify(v) for v in obj]
        return [v for v in out if v not in (None, "", [], {})]
    return obj


def to_json_bytes(obj: Any) -> bytes:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def gzip_compress(data: bytes) -> bytes:
    # mtime fixo => saída determinística (cabeçalho 1f 8b identificável).
    import gzip

    return gzip.compress(data, compresslevel=9, mtime=0)


def gzip_decompress(data: bytes) -> bytes:
    if data[:2] != b"\x1f\x8b":
        raise CompressionError("Conteúdo não possui cabeçalho GZIP válido.")
    d = zlib.decompressobj(wbits=31)
    try:
        out = d.decompress(data, MAX_DECOMPRESSED_BYTES + 1)
    except zlib.error as e:
        raise CompressionError("GZIP corrompido.") from e
    if len(out) > MAX_DECOMPRESSED_BYTES or d.unconsumed_tail:
        raise CompressionError("Conteúdo descompactado excede o limite permitido.")
    return out


def b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def b64u_decode(text: str) -> bytes:
    if not _B64U_RE.match(text):
        raise CompressionError("Base64 URL-safe inválido.")
    try:
        return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
    except (binascii.Error, ValueError) as e:
        raise CompressionError("Base64 URL-safe inválido.") from e

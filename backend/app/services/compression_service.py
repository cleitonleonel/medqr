"""Serialização, compressão GZIP/Deflate, Base64 URL-safe (MQ1) e Base43 alfanumérico (MQ2)."""
import base64
import binascii
import json
import re
import zlib
from typing import Any

MAX_DECOMPRESSED_BYTES = 2_000_000  # proteção contra "gzip/deflate bomb"
_B64U_RE = re.compile(r"^[A-Za-z0-9_-]*$")
# 43 caracteres do modo Alfanumérico do QR Code (ISO/IEC 18004) que também são
# 100% válidos sem escape em fragmentos de URL (RFC 3986): remove espaço e '%'.
B43_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$*+-./:"
_B43_INDEX = {ch: idx for idx, ch in enumerate(B43_ALPHABET)}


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


def deflate_compress(data: bytes, *, zdict: bytes | None = None) -> bytes:
    """Raw DEFLATE (RFC 1951, wbits=-15, nível 9) com dicionário opcional (MQ2 sem dict, MQ3 com zdict)."""
    co = zlib.compressobj(level=9, wbits=-15, zdict=zdict) if zdict is not None else zlib.compressobj(level=9, wbits=-15)
    return co.compress(data) + co.flush()


def deflate_decompress(data: bytes, *, zdict: bytes | None = None) -> bytes:
    """Descompacta Raw DEFLATE (com zdict opcional) e proteção contra deflate bomb."""
    if not data:
        raise CompressionError("Código da ficha médica vazio ou incompleto.")
    d = zlib.decompressobj(wbits=-15, zdict=zdict) if zdict is not None else zlib.decompressobj(wbits=-15)
    try:
        out = d.decompress(data, MAX_DECOMPRESSED_BYTES + 1)
        if len(out) > MAX_DECOMPRESSED_BYTES or d.unconsumed_tail:
            raise CompressionError("Conteúdo descompactado excede o limite permitido.")
        tail = d.flush(MAX_DECOMPRESSED_BYTES + 1 - len(out))
        out += tail
    except zlib.error as e:
        raise CompressionError("Não foi possível ler os dados do QR Code (conteúdo corrompido).") from e
    if len(out) > MAX_DECOMPRESSED_BYTES or not d.eof:
        raise CompressionError("Conteúdo da ficha incompleto ou excede o limite permitido.")
    return out


def b43_encode(data: bytes) -> str:
    """Codifica bytes em Base43 (2 bytes -> 3 chars, 1 byte -> 2 chars) compatível com QR Alphanumeric + RFC 3986."""
    out: list[str] = []
    n = len(data)
    for i in range(0, n, 2):
        if i + 1 < n:
            x = (data[i] << 8) | data[i + 1]
            c = x % 43
            x //= 43
            b = x % 43
            a = x // 43
            out.append(B43_ALPHABET[c] + B43_ALPHABET[b] + B43_ALPHABET[a])
        else:
            x = data[i]
            out.append(B43_ALPHABET[x % 43] + B43_ALPHABET[x // 43])
    return "".join(out)


def b43_decode(text: str) -> bytes:
    """Decodifica texto Base43 validando alfabeto, comprimento e limites de 16/8 bits."""
    n = len(text)
    if n % 3 == 1:
        raise CompressionError("Código da ficha médica inválido.")
    out = bytearray()
    for i in range(0, n, 3):
        rem = n - i
        try:
            c = _B43_INDEX[text[i]]
            b = _B43_INDEX[text[i + 1]]
            a = _B43_INDEX[text[i + 2]] if rem >= 3 else 0
        except KeyError as e:
            raise CompressionError("Código da ficha médica inválido.") from e
        if rem >= 3:
            x = c + 43 * b + 1849 * a
            if x > 0xFFFF:
                raise CompressionError("Código da ficha médica inválido.")
            out.append(x >> 8)
            out.append(x & 0xFF)
        else:
            x = c + 43 * b
            if x > 0xFF:
                raise CompressionError("Código da ficha médica inválido.")
            out.append(x)
    return bytes(out)


def b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def b64u_decode(text: str) -> bytes:
    if not _B64U_RE.match(text):
        raise CompressionError("Base64 URL-safe inválido.")
    try:
        return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
    except (binascii.Error, ValueError) as e:
        raise CompressionError("Base64 URL-safe inválido.") from e

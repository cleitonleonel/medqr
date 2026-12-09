"""Payload médico versionado, envelopes MQ1/MQ2/MQ3, fragmentação e renderização de QR Code.

Envelopes suportados:
  MQ1.<modo>.<gid>.<idx>.<total>.<dados-base64url>  (legado: JSON + GZIP + Base64URL)
  MQ2.<modo>.<gid>.<idx>.<total>.<dados-base43>     (legado: chaves curtas + Raw Deflate + Base43)
  MQ3.<modo>.<gid>.<idx>.<total>.<dados-base43>     (padrão: chaves curtas + normalização reversível + Raw Deflate c/ zdict + Base43)
    modo  G = compactado | E = compactado + AES-256-GCM
    gid   6 hex do SHA-256 de "<modo>.<dados>" completos (minúsculo no MQ1, MAIÚSCULO no MQ2/MQ3)
"""
import hashlib
import io
import json
import re
from dataclasses import dataclass
from datetime import date
from typing import Any

import qrcode
from qrcode.constants import ERROR_CORRECT_L, ERROR_CORRECT_M, ERROR_CORRECT_Q
from qrcode.exceptions import DataOverflowError

from app.services import compression_service as cs
from app.services import crypto_service
from app.services.mq3_dict import MQ3_ZDICT

FORMAT_ID = "MQ"
ENVELOPE_VERSION = 3
SUPPORTED_ENVELOPE_VERSIONS = (1, 2, 3)
PREFIX = f"{FORMAT_ID}{ENVELOPE_VERSION}"
PAYLOAD_VERSION = 1  # versão máxima do esquema suportada por este código
PAYLOAD_TYPE = "medical_id"
ECC = {"L": ERROR_CORRECT_L, "M": ERROR_CORRECT_M, "Q": ERROR_CORRECT_Q}

_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_COMPACT_DATE_RE = re.compile(r"^\d{8}$")
_ORGAN_DONOR_TO_INT = {"nao_informado": 0, "sim": 1, "nao": 2}
_INT_TO_ORGAN_DONOR = {0: "nao_informado", 1: "sim", 2: "nao"}

# Mapa canônico por seção de chaves longas → curtas do protocolo MQ2
# (espelhado em shared/schema/mq2_keymap.v1.json e frontend/src/utils/medicalPayload.ts).
# Escopar por seção garante que campos futuros desconhecidos (e suas subchaves)
# nunca sejam alterados na compactação ou expansão.
MQ2_KEY_MAP: dict[str, dict[str, str]] = {
    "root": {
        "version": "v",
        "type": "t",
        "issued_at": "i",
        "person": "p",
        "medical": "m",
        "medications": "d",
        "emergency_contacts": "e",
        "professionals": "r",
        "additional_info": "a",
        "_sig": "_s",
    },
    "person": {
        "name": "n",
        "birth_date": "b",
        "sex": "s",
        "blood_type": "bt",
        "phone": "ph",
        "city": "c",
        "state": "st",
        "health_plan": "hp",
        "health_plan_card": "hc",
        "sus_card": "sc",
        "notes": "nt",
    },
    "medical": {
        "drug_allergies": "da",
        "food_allergies": "fa",
        "drug_intolerances": "di",
        "chronic_diseases": "cd",
        "neurological_conditions": "nc",
        "cardiovascular_conditions": "cc",
        "respiratory_conditions": "rc",
        "ongoing_treatments": "ot",
        "implants": "im",
        "surgeries": "su",
        "hospitalizations": "ho",
        "other_conditions": "oc",
        "seizures": "sz",
        "vaccines": "va",
        "organ_donor": "od",
        "advance_directives": "ad",
    },
    "medications": {
        "name": "n",
        "dosage": "ds",
        "presentation": "pr",
        "time": "tm",
        "posology": "ps",
        "notes": "nt",
    },
    "emergency_contacts": {
        "name": "n",
        "relationship": "rl",
        "phone": "ph",
        "alt_phone": "ap",
    },
    "professionals": {
        "name": "n",
        "specialty": "sp",
        "phone": "ph",
        "institution": "in",
    },
    "_sig": {
        "alg": "g",
        "kid": "k",
        "val": "w",
    },
}
MQ2_REVERSE_KEY_MAP: dict[str, dict[str, str]] = {
    section: {short: full for full, short in mapping.items()}
    for section, mapping in MQ2_KEY_MAP.items()
}


def _map_dict(obj: Any, mapping: dict[str, str]) -> Any:
    if not isinstance(obj, dict):
        return obj
    return {mapping.get(k, k): v for k, v in obj.items()}


def _map_list_of_dicts(items: Any, mapping: dict[str, str]) -> Any:
    if not isinstance(items, list):
        return items
    return [_map_dict(item, mapping) for item in items]


def compact_keys(obj: Any) -> Any:
    """Converte chaves conhecidas do payload medical_id para aliases curtos (MQ2), preservando chaves desconhecidas."""
    if not isinstance(obj, dict):
        return obj
    root_map = MQ2_KEY_MAP["root"]
    out: dict[str, Any] = {}
    for k, v in obj.items():
        if k in ("person", "medical", "_sig"):
            mapped = _map_dict(v, MQ2_KEY_MAP[k])
        elif k in ("medications", "emergency_contacts", "professionals"):
            mapped = _map_list_of_dicts(v, MQ2_KEY_MAP[k])
        else:
            mapped = v
        out[root_map.get(k, k)] = mapped
    return out


def expand_keys(obj: Any) -> Any:
    """Restaura chaves curtas (MQ2/MQ3) para os nomes completos do schema medical_id, preservando chaves desconhecidas."""
    if not isinstance(obj, dict):
        return obj
    root_rev = MQ2_REVERSE_KEY_MAP["root"]
    out: dict[str, Any] = {}
    for k, v in obj.items():
        full_k = root_rev.get(k, k)
        if full_k in ("person", "medical", "_sig"):
            restored = _map_dict(v, MQ2_REVERSE_KEY_MAP[full_k])
        elif full_k in ("medications", "emergency_contacts", "professionals"):
            restored = _map_list_of_dicts(v, MQ2_REVERSE_KEY_MAP[full_k])
        else:
            restored = v
        out[full_k] = restored
    return out


def compact_mq3_payload(payload: dict) -> dict:
    """Compacta chaves + normalizações 100% reversíveis do MQ3 (datas ISO, organ_donor e type padrão implícito)."""
    c = compact_keys(payload)
    if c.get("t") == PAYLOAD_TYPE:
        c.pop("t")
    if isinstance(c.get("i"), str) and _ISO_DATE_RE.match(c["i"]):
        c["i"] = c["i"].replace("-", "")
    if isinstance(c.get("p"), dict):
        p = dict(c["p"])
        if isinstance(p.get("b"), str) and _ISO_DATE_RE.match(p["b"]):
            p["b"] = p["b"].replace("-", "")
        c["p"] = p
    if isinstance(c.get("m"), dict):
        m = dict(c["m"])
        if isinstance(m.get("od"), str) and m["od"] in _ORGAN_DONOR_TO_INT:
            m["od"] = _ORGAN_DONOR_TO_INT[m["od"]]
        c["m"] = m
    return c


def expand_mq3_payload(obj: Any) -> Any:
    """Reverte as normalizações reversíveis do MQ3 e restaura chaves completas (100% lossless para Ed25519)."""
    if not isinstance(obj, dict):
        return obj
    c = dict(obj)
    if "t" not in c and "type" not in c:
        c["t"] = PAYLOAD_TYPE
    if isinstance(c.get("i"), str) and _COMPACT_DATE_RE.match(c["i"]):
        d = c["i"]
        c["i"] = f"{d[:4]}-{d[4:6]}-{d[6:8]}"
    if isinstance(c.get("p"), dict):
        p = dict(c["p"])
        if isinstance(p.get("b"), str) and _COMPACT_DATE_RE.match(p["b"]):
            d = p["b"]
            p["b"] = f"{d[:4]}-{d[4:6]}-{d[6:8]}"
        c["p"] = p
    if isinstance(c.get("m"), dict):
        m = dict(c["m"])
        od = m.get("od")
        if isinstance(od, int) and not isinstance(od, bool) and od in _INT_TO_ORGAN_DONOR:
            m["od"] = _INT_TO_ORGAN_DONOR[od]
        c["m"] = m
    return expand_keys(c)

MEDICAL_KEYS = [
    "drug_allergies", "food_allergies", "drug_intolerances", "chronic_diseases",
    "neurological_conditions", "cardiovascular_conditions", "respiratory_conditions",
    "ongoing_treatments", "implants",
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
            "health_plan": None if "health_plan" in excluded else p.get("health_plan"),
            "health_plan_card": None if "health_plan" in excluded else p.get("health_plan_card"),
            "sus_card": None if "health_plan" in excluded else p.get("sus_card"),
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
    version: int = ENVELOPE_VERSION


def encode_payload(payload: dict, passphrase: str | None = None, *, version: int = ENVELOPE_VERSION) -> Encoded:
    if version not in SUPPORTED_ENVELOPE_VERSIONS:
        raise QRFormatError(f"Versão de envelope não suportada: {FORMAT_ID}{version}.")
    raw_full = cs.to_json_bytes(payload)
    if version == 3:
        wire_json = cs.to_json_bytes(compact_mq3_payload(payload))
        compressed = cs.deflate_compress(wire_json, zdict=MQ3_ZDICT)
        if passphrase:
            blob = crypto_service.encrypt(compressed, passphrase, aad=f"{FORMAT_ID}3.E".encode())
            return Encoded("E", cs.b43_encode(blob), len(raw_full), len(compressed), version=3)
        return Encoded("G", cs.b43_encode(compressed), len(raw_full), len(compressed), version=3)
    if version == 2:
        wire_json = cs.to_json_bytes(compact_keys(payload))
        compressed = cs.deflate_compress(wire_json)
        if passphrase:
            blob = crypto_service.encrypt(compressed, passphrase, aad=f"{FORMAT_ID}2.E".encode())
            return Encoded("E", cs.b43_encode(blob), len(raw_full), len(compressed), version=2)
        return Encoded("G", cs.b43_encode(compressed), len(raw_full), len(compressed), version=2)

    gz = cs.gzip_compress(raw_full)
    if passphrase:
        blob = crypto_service.encrypt(gz, passphrase, aad=f"{FORMAT_ID}1.E".encode())
        return Encoded("E", cs.b64u_encode(blob), len(raw_full), len(gz), version=1)
    return Encoded("G", cs.b64u_encode(gz), len(raw_full), len(gz), version=1)


def _gid(mode: str, body: str, version: int = ENVELOPE_VERSION) -> str:
    h = hashlib.sha256(f"{mode}.{body}".encode()).hexdigest()[:6]
    return h.upper() if version >= 2 else h


def _header(mode: str, gid: str, idx: int, total: int, version: int = ENVELOPE_VERSION) -> str:
    return f"{FORMAT_ID}{version}.{mode}.{gid}.{idx}.{total}."


def _url_prefix(reader_url: str | None) -> str:
    if not reader_url:
        return ""
    cleaned = reader_url.strip().rstrip("#")
    return f"{cleaned}#" if cleaned else ""


def extract_envelope(text: str) -> str:
    """Extrai o envelope MQ1/MQ2 de texto puro, #MQ... ou URL https://.../ler#MQ..."""
    s = text.strip()
    if "#" in s:
        _, frag = s.split("#", 1)
        if frag.startswith(FORMAT_ID):
            return frag.strip()
    return s


def split_fragments(enc: Encoded, max_chars: int, reader_url: str | None = None) -> list[str]:
    gid = _gid(enc.mode, enc.body, enc.version)
    prefix = _url_prefix(reader_url)
    single = prefix + _header(enc.mode, gid, 1, 1, enc.version) + enc.body
    if len(single) <= max_chars:
        return [single]
    size = max_chars - len(prefix) - len(_header(enc.mode, gid, 99, 99, enc.version))
    if size < 100:
        raise ValueError("max_chars muito pequeno.")
    chunks = [enc.body[i : i + size] for i in range(0, len(enc.body), size)]
    return [prefix + _header(enc.mode, gid, i + 1, len(chunks), enc.version) + c for i, c in enumerate(chunks)]


def payload_chars(enc: Encoded, reader_url: str | None = None) -> int:
    return len(_url_prefix(reader_url)) + len(_header(enc.mode, "000000", 1, 1, enc.version)) + len(enc.body)


# ---------------------------------------------------------------- decode
@dataclass
class Fragment:
    mode: str
    gid: str
    idx: int
    total: int
    chunk: str
    version: int = 1


def parse_fragment(text: str) -> Fragment:
    parts = extract_envelope(text).split(".", 5)
    if len(parts) != 6 or not parts[0].startswith(FORMAT_ID):
        raise QRFormatError("Este QR Code não é uma identificação médica MedQR.")
    ver_str = parts[0][len(FORMAT_ID) :]
    if not ver_str.isdigit() or int(ver_str) not in SUPPORTED_ENVELOPE_VERSIONS:
        raise QRFormatError(f"Versão de envelope não suportada: {parts[0]}.")
    version = int(ver_str)
    mode, gid, idx_s, total_s, chunk = parts[1:]
    if mode not in ("G", "E"):
        raise QRFormatError("Modo de codificação desconhecido.")
    try:
        idx, total = int(idx_s), int(total_s)
    except ValueError as e:
        raise QRFormatError("Cabeçalho de fragmento inválido.") from e
    if not (1 <= idx <= total <= 99):
        raise QRFormatError("Numeração de fragmento inválida.")
    return Fragment(mode, gid, idx, total, chunk, version=version)


def reassemble(texts: list[str], passphrase: str | None = None) -> tuple[dict, list[str]]:
    frags = [parse_fragment(t) for t in texts]
    first = frags[0]
    if any((f.version, f.gid, f.mode, f.total) != (first.version, first.gid, first.mode, first.total) for f in frags):
        raise QRFormatError("Os QR Codes pertencem a cadastros/emissões diferentes.")
    by_idx = {f.idx: f.chunk for f in frags}
    missing = [i for i in range(1, first.total + 1) if i not in by_idx]
    if missing:
        raise QRFormatError(f"Faltam fragmentos: {', '.join(map(str, missing))} de {first.total}.")
    body = "".join(by_idx[i] for i in range(1, first.total + 1))
    if _gid(first.mode, body, first.version) != first.gid:
        raise QRFormatError("Dados corrompidos: a verificação de integridade falhou.")
    blob = cs.b43_decode(body) if first.version >= 2 else cs.b64u_decode(body)
    if first.mode == "E":
        if not passphrase:
            raise QRFormatError("Este QR Code é criptografado: informe a senha.")
        blob = crypto_service.decrypt(blob, passphrase, aad=f"{FORMAT_ID}{first.version}.E".encode())
    if first.version == 3:
        raw = cs.deflate_decompress(blob, zdict=MQ3_ZDICT)
    elif first.version == 2:
        raw = cs.deflate_decompress(blob)
    else:
        raw = cs.gzip_decompress(blob)
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise QRFormatError("Conteúdo descompactado não é JSON válido.") from e
    if first.version == 3:
        payload = expand_mq3_payload(payload)
    elif first.version == 2:
        payload = expand_keys(payload)
    return validate_payload(payload)


# ---------------------------------------------------------------- render
# Acima deste limite de caracteres em um único QR, a logo central é omitida
# automaticamente para evitar ECC Q em matriz muito densa (leitura garantida em 4,4 cm).
LOGO_MAX_CHARS = 700


@dataclass
class QRVisualOptions:
    style: str = "square"          # square | rounded | dots | classy
    eye_style: str = "square"      # square | rounded | circle
    fg_color: str = "#000000"
    bg_color: str = "#FFFFFF"
    gradient_color: str | None = None
    embed_logo: bool = False


def _hex_to_rgb(hx: str) -> tuple[int, int, int]:
    h = hx.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _lerp_rgb(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(a[0] + (b[0] - a[0]) * t),
        int(a[1] + (b[1] - a[1]) * t),
        int(a[2] + (b[2] - a[2]) * t),
    )


def _in_finder(r: int, c: int, n: int) -> bool:
    return (r < 7 and c < 7) or (r < 7 and c >= n - 7) or (r >= n - 7 and c < 7)


def _draw_eye(draw, x0: int, y0: int, cell: int, eye_style: str, fg: tuple[int, int, int], bg: tuple[int, int, int]) -> None:
    size = 7 * cell
    outer = [x0, y0, x0 + size - 1, y0 + size - 1]
    mid = [x0 + cell, y0 + cell, x0 + 6 * cell - 1, y0 + 6 * cell - 1]
    inner = [x0 + 2 * cell, y0 + 2 * cell, x0 + 5 * cell - 1, y0 + 5 * cell - 1]
    if eye_style == "circle":
        draw.ellipse(outer, fill=fg)
        draw.ellipse(mid, fill=bg)
        draw.ellipse(inner, fill=fg)
    elif eye_style == "rounded":
        draw.rounded_rectangle(outer, radius=int(cell * 1.9), fill=fg)
        draw.rounded_rectangle(mid, radius=int(cell * 1.3), fill=bg)
        draw.rounded_rectangle(inner, radius=int(cell * 0.9), fill=fg)
    else:
        draw.rectangle(outer, fill=fg)
        draw.rectangle(mid, fill=bg)
        draw.rectangle(inner, fill=fg)


def _draw_center_logo(img, bg: tuple[int, int, int]) -> None:
    from PIL import ImageDraw

    draw = ImageDraw.Draw(img)
    w, h = img.size
    # Logo ocupa ~15% da imagem total — nítida e segura mesmo em QR Codes densos (ECC Q 25%).
    badge_size = int(min(w, h) * 0.15)
    pad = max(3, int(badge_size * 0.10))
    cx, cy = w // 2, h // 2

    # Moldura de respiro na cor de fundo
    o0, o1 = cx - badge_size // 2 - pad, cy - badge_size // 2 - pad
    o2, o3 = cx + badge_size // 2 + pad, cy + badge_size // 2 + pad
    draw.rounded_rectangle([o0, o1, o2, o3], radius=int((badge_size + 2 * pad) * 0.28), fill=bg)

    # Emblema oficial MedQR (quadrado arredondado vermelho + cruz branca)
    b0, b1 = cx - badge_size // 2, cy - badge_size // 2
    b2, b3 = cx + badge_size // 2, cy + badge_size // 2
    draw.rounded_rectangle([b0, b1, b2, b3], radius=int(badge_size * 0.26), fill=(214, 40, 57))

    arm_w = max(4, int(badge_size * 0.22))
    arm_l = int(badge_size * 0.60)
    # Barra vertical da cruz
    draw.rounded_rectangle(
        [cx - arm_w // 2, cy - arm_l // 2, cx + arm_w // 2, cy + arm_l // 2],
        radius=max(2, arm_w // 5),
        fill=(255, 255, 255),
    )
    # Barra horizontal da cruz
    draw.rounded_rectangle(
        [cx - arm_l // 2, cy - arm_w // 2, cx + arm_l // 2, cy + arm_w // 2],
        radius=max(2, arm_w // 5),
        fill=(255, 255, 255),
    )


def render_qr_png(
    text: str,
    ecc: str = "M",
    box_size: int = 12,
    border: int = 4,
    visual: QRVisualOptions | None = None,
) -> tuple[bytes, int]:
    from PIL import Image, ImageDraw

    v = visual or QRVisualOptions()
    use_logo = v.embed_logo and len(text) <= LOGO_MAX_CHARS
    effective_ecc = "Q" if (use_logo and ecc in ("L", "M")) else ecc
    qr = qrcode.QRCode(version=None, error_correction=ECC[effective_ecc], box_size=box_size, border=border)
    qr.add_data(text)
    try:
        qr.make(fit=True)
    except (DataOverflowError, ValueError) as e:
        raise PayloadTooLarge(len(text), 0, 0) from e

    # Caminho rápido clássico quando sem estilização
    if (
        v.style == "square"
        and v.eye_style == "square"
        and v.fg_color.upper() == "#000000"
        and v.bg_color.upper() == "#FFFFFF"
        and not v.gradient_color
        and not use_logo
    ):
        img = qr.make_image(fill_color="black", back_color="white").convert("RGB")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue(), qr.version

    matrix = qr.get_matrix()
    total_modules = len(matrix)
    n = total_modules - 2 * border
    cell = max(10, box_size)
    dim = total_modules * cell

    fg_rgb = _hex_to_rgb(v.fg_color)
    bg_rgb = _hex_to_rgb(v.bg_color)
    grad_rgb = _hex_to_rgb(v.gradient_color) if v.gradient_color else None

    img = Image.new("RGB", (dim, dim), bg_rgb)
    draw = ImageDraw.Draw(img)

    # Desenha os 3 olhos (finder patterns)
    eye_origins = [(border, border), (border, border + n - 7), (border + n - 7, border)]
    for er, ec in eye_origins:
        t = ((er - border) + (ec - border)) / max(1, 2 * n)
        eye_fg = _lerp_rgb(fg_rgb, grad_rgb, t) if grad_rgb else fg_rgb
        _draw_eye(draw, ec * cell, er * cell, cell, v.eye_style, eye_fg, bg_rgb)

    # Desenha os módulos internos
    for r in range(n):
        mr = r + border
        for c in range(n):
            mc = c + border
            if not matrix[mr][mc] or _in_finder(r, c, n):
                continue
            color = _lerp_rgb(fg_rgb, grad_rgb, (r + c) / max(1, 2 * n)) if grad_rgb else fg_rgb
            x0, y0 = mc * cell, mr * cell
            x1, y1 = x0 + cell - 1, y0 + cell - 1
            if v.style == "dots":
                # Mantém padrões de temporização (r==6 ou c==6) nítidos e círculos cheios
                # nos módulos de dados para garantir leitura 100% estável em jsQR e câmeras móveis.
                if r == 6 or c == 6:
                    draw.rounded_rectangle([x0, y0, x1, y1], radius=max(1, int(cell * 0.24)), fill=color)
                else:
                    draw.rounded_rectangle([x0, y0, x1, y1], radius=max(2, int(cell * 0.48)), fill=color)
            elif v.style == "rounded":
                draw.rounded_rectangle([x0, y0, x1, y1], radius=max(2, int(cell * 0.24)), fill=color)
            elif v.style == "classy":
                # Estilo orgânico: módulo suavemente arredondado com cantos alternados
                draw.rounded_rectangle(
                    [x0, y0, x1, y1],
                    radius=max(2, int(cell * 0.36)),
                    corners=(True, False, True, False),
                    fill=color,
                )
            else:
                draw.rectangle([x0, y0, x1, y1], fill=color)

    if use_logo:
        _draw_center_logo(img, bg_rgb)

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
    visual: QRVisualOptions | None = None,
    protocol_version: int = ENVELOPE_VERSION,
) -> QRSet:
    payload = build_payload(data, issued_at, exclude_sections=exclude_sections)
    from app.services.signature_service import sign_payload

    payload = sign_payload(payload)
    enc = encode_payload(payload, passphrase, version=protocol_version)
    texts = split_fragments(enc, max_chars, reader_url=reader_url)
    if len(texts) > 1 and not allow_fragments:
        raise PayloadTooLarge(payload_chars(enc, reader_url=reader_url), max_chars, len(texts))
    pngs, versions = [], []
    for t in texts:
        png, v = render_qr_png(t, ecc, visual=visual)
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
    return [r.text for r in zxingcpp.read_barcodes(img, formats=zxingcpp.BarcodeFormat.QRCode) if r.text]

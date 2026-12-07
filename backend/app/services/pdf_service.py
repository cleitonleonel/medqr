"""PDF A4: página 1 com carteira (frente/verso, 85,6 x 54 mm) e folhas com ficha completa e QR Code(s)."""
import io

from reportlab.lib.colors import HexColor, white
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

from app.services.card_data import CardView, fmt_date
from app.services.image_service import find_font

NAVY, RED, TEAL, PAPER, GREY = (HexColor(c) for c in ("#14213D", "#D62839", "#0F766E", "#FAFAF7", "#6B7280"))
CARD_W, CARD_H = 85.6 * mm, 54 * mm
PAGE_W, PAGE_H = 210 * mm, 297 * mm

_fonts: tuple[str, str] | None = None


def fonts() -> tuple[str, str]:
    global _fonts
    if _fonts is None:
        reg, bold = find_font(False), find_font(True)
        if reg and bold:
            pdfmetrics.registerFont(TTFont("MQ", reg))
            pdfmetrics.registerFont(TTFont("MQ-B", bold))
            _fonts = ("MQ", "MQ-B")
        else:
            _fonts = ("Helvetica", "Helvetica-Bold")
    return _fonts


def _text_lines(c: Canvas, text: str, x, y, width, font, size, leading, max_lines=None, color=NAVY) -> float:
    lines = simpleSplit(text, font, size, width)
    if max_lines and len(lines) > max_lines:
        lines = lines[:max_lines]
        lines[-1] = lines[-1].rstrip(" ,;") + "…"
    c.setFont(font, size)
    c.setFillColor(color)
    for ln in lines:
        c.drawString(x, y, ln)
        y -= leading
    return y


def _cross(c: Canvas, cx, cy, r, color):
    t = r / 3
    c.setFillColor(color)
    c.rect(cx - t, cy - r, 2 * t, 2 * r, stroke=0, fill=1)
    c.rect(cx - r, cy - t, 2 * r, 2 * t, stroke=0, fill=1)


def _photo(c: Canvas, x, y, w, h, photo: bytes | None, initials: str):
    reg, bold = fonts()
    if photo:
        c.saveState()
        p = c.beginPath()
        p.rect(x, y, w, h)
        c.clipPath(p, stroke=0)
        img = ImageReader(io.BytesIO(photo))
        iw, ih = img.getSize()
        s = max(w / iw, h / ih)
        c.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s)
        c.restoreState()
    else:
        c.setFillColor(HexColor("#E5E7EB"))
        c.rect(x, y, w, h, stroke=0, fill=1)
        c.setFillColor(GREY)
        c.setFont(bold, 18)
        c.drawCentredString(x + w / 2, y + h / 2 - 6, initials)
    c.setStrokeColor(NAVY)
    c.setLineWidth(0.6)
    c.rect(x, y, w, h, stroke=1, fill=0)


def draw_front(c: Canvas, x, y, v: CardView, photo: bytes | None):
    reg, bold = fonts()
    c.setFillColor(PAPER); c.rect(x, y, CARD_W, CARD_H, stroke=0, fill=1)
    c.setFillColor(NAVY); c.rect(x, y + CARD_H - 9 * mm, CARD_W, 9 * mm, stroke=0, fill=1)
    c.setFillColor(white); c.setFont(bold, 8); c.drawString(x + 3.5 * mm, y + CARD_H - 5.6 * mm, "IDENTIFICAÇÃO MÉDICA")
    _cross(c, x + CARD_W - 6 * mm, y + CARD_H - 4.5 * mm, 2.6 * mm, RED)
    _photo(c, x + 3.5 * mm, y + CARD_H - 38 * mm, 20 * mm, 26 * mm, photo, v.initials)
    x0, wt = x + 27 * mm, CARD_W - 30.5 * mm
    ty = _text_lines(c, v.name, x0, y + CARD_H - 15.5 * mm, wt, bold, 9.5, 4.4 * mm, 2)
    c.setFillColor(GREY); c.setFont(reg, 7)
    c.drawString(x0, ty - 0.5 * mm, f"Nasc. {v.birth}" + (f" · {v.age} anos" if v.age is not None else ""))
    c.setFillColor(RED); c.roundRect(x0, y + 16 * mm, 17 * mm, 10 * mm, 1.5 * mm, stroke=0, fill=1)
    c.setFillColor(white); c.setFont(bold, 14); c.drawCentredString(x0 + 8.5 * mm, y + 19.2 * mm, v.blood)
    c.setFillColor(GREY); c.setFont(reg, 6); c.drawString(x0 + 19 * mm, y + 23 * mm, "Tipo sanguíneo")
    cy = y + 11.5 * mm
    if v.alerts:
        cy = _text_lines(c, "ALERGIAS: " + ", ".join(v.alerts), x + 3.5 * mm, cy, CARD_W - 7 * mm, bold, 6.3, 2.9 * mm, 2, RED)
    if v.conditions:
        _text_lines(c, "CONDIÇÕES: " + ", ".join(v.conditions), x + 3.5 * mm, cy - 0.5 * mm, CARD_W - 7 * mm, reg, 6.3, 2.9 * mm, 2 if not v.alerts else 1)
    c.setFillColor(TEAL); c.rect(x, y, CARD_W, 1.2 * mm, stroke=0, fill=1)


def draw_back(c: Canvas, x, y, v: CardView, qr_pngs: list[bytes]):
    reg, bold = fonts()
    c.setFillColor(PAPER); c.rect(x, y, CARD_W, CARD_H, stroke=0, fill=1)
    c.setFillColor(NAVY); c.rect(x, y + CARD_H - 7 * mm, CARD_W, 7 * mm, stroke=0, fill=1)
    c.setFillColor(white); c.setFont(bold, 7.5); c.drawString(x + 3.5 * mm, y + CARD_H - 4.6 * mm, "EM CASO DE EMERGÊNCIA")
    qs = 44 * mm
    if len(qr_pngs) == 1:
        c.drawImage(ImageReader(io.BytesIO(qr_pngs[0])), x + 2 * mm, y + 1.5 * mm, qs, qs)
    else:
        c.setStrokeColor(NAVY); c.rect(x + 2 * mm, y + 1.5 * mm, qs, qs, stroke=1, fill=0)
        _text_lines(c, f"Dados distribuídos em {len(qr_pngs)} QR Codes. Veja a folha completa.", x + 5 * mm, y + 40 * mm, qs - 6 * mm, bold, 7, 3.6 * mm)
    x0, wt = x + 48 * mm, CARD_W - 51 * mm
    cy = y + CARD_H - 11.5 * mm
    for label, phone in v.contacts[:3]:
        cy = _text_lines(c, label, x0, cy, wt, bold, 6.5, 2.9 * mm, 2)
        cy = _text_lines(c, phone or "—", x0, cy, wt, reg, 7, 4.2 * mm, 1, RED)
    if not v.contacts:
        _text_lines(c, "Sem contatos cadastrados", x0, cy, wt, reg, 6.5, 3 * mm, 1, GREY)
    _text_lines(c, "Aponte a câmera: os dados estão no próprio QR Code e abrem sem internet.", x0, y + 11 * mm, wt, reg, 5.5, 2.5 * mm, 4, GREY)
    c.setFillColor(TEAL); c.rect(x, y, CARD_W, 1.2 * mm, stroke=0, fill=1)


class Sheet:
    """Cursor de fluxo para a ficha completa (A4)."""

    M = 16 * mm

    def __init__(self, c: Canvas, v: CardView):
        self.c, self.v = c, v
        self.reg, self.bold = fonts()
        self.y = PAGE_H - self.M

    def ensure(self, h):
        if self.y - h < self.M:
            self.c.showPage()
            self.y = PAGE_H - self.M
            self.c.setFillColor(GREY); self.c.setFont(self.reg, 8)
            self.c.drawString(self.M, self.y, f"{self.v.name} · continuação")
            self.y -= 8 * mm

    def title(self, text):
        self.ensure(14 * mm)
        self.y -= 3 * mm
        self.c.setFillColor(TEAL); self.c.setFont(self.bold, 10.5)
        self.c.drawString(self.M, self.y, text)
        self.c.setStrokeColor(TEAL); self.c.setLineWidth(0.5)
        self.c.line(self.M, self.y - 1.5 * mm, PAGE_W - self.M, self.y - 1.5 * mm)
        self.y -= 6 * mm

    def kv(self, label, value, color=NAVY):
        if not value:
            return
        w = PAGE_W - 2 * self.M - 42 * mm
        lines = simpleSplit(str(value), self.reg, 9, w)
        self.ensure(len(lines) * 4.4 * mm)
        self.c.setFillColor(GREY); self.c.setFont(self.reg, 8.5)
        self.c.drawString(self.M, self.y, label)
        self.y = _text_lines(self.c, str(value), self.M + 42 * mm, self.y, w, self.reg, 9, 4.4 * mm, color=color) - 0.8 * mm

    def items(self, label, items, color=NAVY):
        if items:
            self.kv(label, "; ".join(items), color)


def render_pdf(data: dict, v: CardView, photo: bytes | None, qr_pngs: list[bytes], encrypted: bool) -> bytes:
    reg, bold = fonts()
    buf = io.BytesIO()
    c = Canvas(buf, pagesize=(PAGE_W, PAGE_H))
    c.setTitle(f"Carteira médica — {v.name}")
    c.setAuthor("MedQR")

    # ---- Página 1: carteira em formato cartão
    m = 14.5 * mm
    c.setFillColor(NAVY); c.setFont(bold, 15); c.drawString(m, PAGE_H - 22 * mm, "Carteira de identificação médica")
    c.setFillColor(GREY); c.setFont(reg, 9)
    c.drawString(m, PAGE_H - 28 * mm, "Recorte nas linhas tracejadas. Frente à esquerda, verso à direita; dobre ou plastifique.")
    top = PAGE_H - 36 * mm - CARD_H
    for x, fn in ((m, lambda x: draw_front(c, x, top, v, photo)), (m + CARD_W + 10 * mm, lambda x: draw_back(c, x, top, v, qr_pngs))):
        fn(x)
        c.setStrokeColor(GREY); c.setDash(2, 2); c.setLineWidth(0.4)
        c.rect(x - 1.5 * mm, top - 1.5 * mm, CARD_W + 3 * mm, CARD_H + 3 * mm, stroke=1, fill=0)
        c.setDash()
    c.setFillColor(GREY); c.setFont(reg, 8)
    notes = ["Imprima em 100% (sem ajustar à página) para manter o QR Code legível.",
             "O QR Code carrega os dados dentro dele mesmo: não precisa de internet nem de servidor."]
    if encrypted:
        notes.append("QR Code CRIPTOGRAFADO: a leitura exige a senha definida na emissão. Guarde-a em local seguro.")
    else:
        notes.append("Atenção: este QR Code NÃO é criptografado. Qualquer pessoa que o escaneie lê as informações médicas.")
    y = top - 14 * mm
    for n in notes:
        y = _text_lines(c, "• " + n, m, y, PAGE_W - 2 * m, reg, 8.5, 4.2 * mm, color=RED if "Atenção" in n or "CRIPTO" in n else GREY)
    c.showPage()

    # ---- Ficha completa
    s = Sheet(c, v)
    c.setFillColor(NAVY); c.rect(0, PAGE_H - 34 * mm, PAGE_W, 34 * mm, stroke=0, fill=1)
    c.setFillColor(white); c.setFont(bold, 17)
    nm = simpleSplit(v.name, bold, 17, PAGE_W - 2 * s.M - 60 * mm)[:2]
    for i, ln in enumerate(nm):
        c.drawString(s.M, PAGE_H - 15 * mm - i * 7 * mm, ln)
    c.setFont(reg, 9); c.drawString(s.M, PAGE_H - 28 * mm, "Ficha médica de emergência")
    c.setFillColor(RED); c.roundRect(PAGE_W - s.M - 24 * mm, PAGE_H - 26 * mm, 24 * mm, 16 * mm, 2 * mm, stroke=0, fill=1)
    c.setFillColor(white); c.setFont(bold, 20); c.drawCentredString(PAGE_W - s.M - 12 * mm, PAGE_H - 21 * mm, v.blood)
    s.y = PAGE_H - 34 * mm - 8 * mm

    # QR Code(s) grandes
    n = len(qr_pngs)
    side = 70 * mm if n == 1 else 62 * mm
    cols = 1 if n == 1 else 2
    rows = -(-n // cols)
    s.ensure(side + 14 * mm)
    top_qr = s.y
    if n == 1:
        c.drawImage(ImageReader(io.BytesIO(qr_pngs[0])), PAGE_W - s.M - side, top_qr - side, side, side)
        _text_lines(c, "Escaneie com a câmera do celular. As informações estão dentro do próprio QR Code e abrem mesmo sem internet (use o leitor do MedQR instalado).",
                    s.M, top_qr - 4 * mm, PAGE_W - 2 * s.M - side - 8 * mm, reg, 9, 4.6 * mm, color=GREY)
        s.y = top_qr - side - 4 * mm
    else:
        _text_lines(c, f"Os dados estão distribuídos em {n} QR Codes. Leia todos, em qualquer ordem, no leitor do MedQR.",
                    s.M, top_qr - 2 * mm, PAGE_W - 2 * s.M, reg, 9, 4.6 * mm, color=GREY)
        top_qr -= 10 * mm
        for i, png in enumerate(qr_pngs):
            r, col = divmod(i, cols)
            if r and col == 0 and top_qr - (r + 1) * (side + 8 * mm) < s.M:
                pass
            x = s.M + col * (side + 20 * mm)
            yy = top_qr - (r + 1) * (side + 8 * mm) + 8 * mm
            if yy < s.M:  # nova página para QRs restantes
                c.showPage(); top_qr = PAGE_H - s.M; yy = top_qr - side
            c.drawImage(ImageReader(io.BytesIO(png)), x, yy, side, side)
            c.setFillColor(NAVY); c.setFont(bold, 9); c.drawString(x + 2 * mm, yy - 4 * mm, f"QR {i + 1} de {n}")
        s.y = top_qr - rows * (side + 8 * mm) - 2 * mm

    p, med = data["personal"], data.get("medical") or {}
    s.title("Dados pessoais")
    s.kv("Nascimento", fmt_date(p.get("birth_date")) + (f" ({v.age} anos)" if v.age is not None else ""))
    s.kv("Sexo", {"F": "Feminino", "M": "Masculino", "O": "Outro"}.get(p.get("sex") or ""))
    s.kv("CPF", p.get("cpf")); s.kv("Telefone", p.get("phone"))
    s.kv("Endereço", ", ".join(x for x in (p.get("address"), p.get("city"), p.get("state")) if x))
    s.kv("Observações", p.get("notes"))
    s.title("Informações médicas")
    s.kv("Tipo sanguíneo", v.blood if v.blood != "—" else None)
    s.items("Alergias medicamentosas", med.get("drug_allergies"), RED)
    s.items("Alergias alimentares", med.get("food_allergies"), RED)
    s.items("Intolerâncias", med.get("drug_intolerances"), RED)
    for label, key in (("Doenças crônicas", "chronic_diseases"), ("Neurológicas", "neurological_conditions"),
                       ("Cardiovasculares", "cardiovascular_conditions"), ("Respiratórias", "respiratory_conditions"),
                       ("Cirurgias", "surgeries"), ("Internações", "hospitalizations"), ("Outras condições", "other_conditions")):
        s.items(label, med.get(key))
    s.kv("Convulsões", med.get("seizures"))
    if data.get("medications"):
        s.title("Medicamentos em uso")
        for md in data["medications"]:
            extra = " · ".join(x for x in (md.get("dosage"), md.get("presentation"), md.get("time"), md.get("posology")) if x)
            s.kv(md["name"], extra + (f" — {md['notes']}" if md.get("notes") else ""))
    if data.get("emergency_contacts"):
        s.title("Contatos de emergência")
        for ct in v.contacts:
            s.kv(ct[0], ct[1], RED)
    if data.get("professionals"):
        s.title("Profissionais responsáveis")
        for pr in data["professionals"]:
            s.kv(pr["name"], " · ".join(x for x in (pr.get("specialty"), pr.get("institution"), pr.get("phone")) if x))
    if data.get("additional_info"):
        s.title("Informações adicionais")
        s.kv("Importante", data["additional_info"])
    c.save()
    return buf.getvalue()

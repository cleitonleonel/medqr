"""Tratamento de foto e renderização PNG da carteira (frente e verso, 300 dpi)."""
import io
import os

from PIL import Image, ImageDraw, ImageFont, ImageOps

from app.services.card_data import CardView

NAVY, RED, TEAL, PAPER, GREY = "#14213D", "#D62839", "#0F766E", "#FAFAF7", "#6B7280"
DPI = 300
PX_MM = DPI / 25.4
CARD_W, CARD_H = 85.6, 54.0

_FONT_DIRS = ["/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/dejavu", "/Library/Fonts"]


def find_font(bold: bool) -> str | None:
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    for d in _FONT_DIRS:
        p = os.path.join(d, name)
        if os.path.exists(p):
            return p
    return None


def font(size_pt: float, bold=False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    px = max(8, int(size_pt * DPI / 72))
    path = find_font(bold)
    return ImageFont.truetype(path, px) if path else ImageFont.load_default(px)


def mm(v: float) -> int:
    return int(round(v * PX_MM))


def process_photo(raw: bytes, max_side: int = 600) -> bytes:
    """Valida, corrige orientação, remove EXIF e reduz a foto para JPEG."""
    try:
        img = Image.open(io.BytesIO(raw))
        img.verify()
        img = Image.open(io.BytesIO(raw))
    except Exception as e:
        raise ValueError("Arquivo não é uma imagem válida.") from e
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((max_side, max_side))
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=85)
    return out.getvalue()


def wrap(draw: ImageDraw.ImageDraw, text: str, f, width: int, max_lines: int) -> list[str]:
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = f"{cur} {w}".strip()
        if draw.textlength(t, font=f) <= width:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        lines[-1] = lines[-1].rstrip(" ,;") + "…"
    return lines


def _cross(d: ImageDraw.ImageDraw, cx: int, cy: int, r: int, color: str):
    t = r // 3
    d.rectangle([cx - t, cy - r, cx + t, cy + r], fill=color)
    d.rectangle([cx - r, cy - t, cx + r, cy + t], fill=color)


def _photo_or_initials(img: Image.Image, d, box, photo: bytes | None, initials: str):
    x, y, w, h = box
    if photo:
        p = ImageOps.fit(Image.open(io.BytesIO(photo)).convert("RGB"), (w, h))
        img.paste(p, (x, y))
    else:
        d.rectangle([x, y, x + w, y + h], fill="#E5E7EB")
        f = font(20, True)
        d.text((x + w // 2, y + h // 2), initials, font=f, fill=GREY, anchor="mm")
    d.rectangle([x, y, x + w, y + h], outline=NAVY, width=3)


def render_front(v: CardView, photo: bytes | None) -> Image.Image:
    W, H = mm(CARD_W), mm(CARD_H)
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, mm(9)], fill=NAVY)
    d.text((mm(3.5), mm(4.5)), "IDENTIFICAÇÃO MÉDICA", font=font(8, True), fill="white", anchor="lm")
    _cross(d, W - mm(6), mm(4.5), mm(2.6), RED)
    _photo_or_initials(img, d, (mm(3.5), mm(12), mm(20), mm(26)), photo, v.initials)
    x0, wtxt = mm(27), W - mm(27) - mm(3.5)
    y = mm(12)
    for line in wrap(d, v.name, font(9.5, True), wtxt, 2):
        d.text((x0, y), line, font=font(9.5, True), fill=NAVY)
        y += mm(4.4)
    d.text((x0, y + mm(0.5)), f"Nasc. {v.birth}" + (f" · {v.age} anos" if v.age is not None else ""),
           font=font(7), fill=GREY)
    by = mm(28)
    d.rounded_rectangle([x0, by, x0 + mm(17), by + mm(10)], radius=mm(1.5), fill=RED)
    d.text((x0 + mm(8.5), by + mm(5.2)), v.blood, font=font(14, True), fill="white", anchor="mm")
    d.text((x0 + mm(19), by + mm(2)), "Tipo sanguíneo", font=font(6), fill=GREY)
    y = mm(40)
    if v.alerts:
        for i, line in enumerate(wrap(d, "ALERGIAS: " + ", ".join(v.alerts), font(6.3, True), W - mm(7), 2)):
            d.text((mm(3.5), y + i * mm(2.9)), line, font=font(6.3, True), fill=RED)
        y += mm(6)
    if v.conditions:
        for i, line in enumerate(wrap(d, "CONDIÇÕES: " + ", ".join(v.conditions), font(6.3), W - mm(7), 2 if not v.alerts else 1)):
            d.text((mm(3.5), y + i * mm(2.9)), line, font=font(6.3), fill=NAVY)
    d.rectangle([0, H - 4, W, H], fill=TEAL)
    return img


def render_back(v: CardView, qr_png: bytes | None, qr_total: int) -> Image.Image:
    W, H = mm(CARD_W), mm(CARD_H)
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, mm(7)], fill=NAVY)
    d.text((mm(3.5), mm(3.5)), "EM CASO DE EMERGÊNCIA", font=font(7.5, True), fill="white", anchor="lm")
    qs = mm(44)
    if qr_png and qr_total == 1:
        q = Image.open(io.BytesIO(qr_png)).convert("RGB").resize((qs, qs), Image.LANCZOS)
        img.paste(q, (mm(2), mm(8.5)))
    else:
        d.rectangle([mm(2), mm(8.5), mm(2) + qs, mm(8.5) + qs], outline=NAVY, width=3)
        for i, line in enumerate(wrap(d, f"Dados distribuídos em {qr_total} QR Codes. Veja a folha completa.", font(7, True), qs - mm(6), 5)):
            d.text((mm(5), mm(12) + i * mm(3.6)), line, font=font(7, True), fill=NAVY)
    x0, wtxt = mm(48), W - mm(48) - mm(3)
    y = mm(9)
    for label, phone in v.contacts[:3]:
        for line in wrap(d, label, font(6.5, True), wtxt, 2):
            d.text((x0, y), line, font=font(6.5, True), fill=NAVY)
            y += mm(2.9)
        d.text((x0, y), phone or "—", font=font(7), fill=RED)
        y += mm(4.2)
    if not v.contacts:
        d.text((x0, y), "Sem contatos cadastrados", font=font(6.5), fill=GREY)
    for i, line in enumerate(wrap(d, "Aponte a câmera: os dados estão no próprio QR Code e abrem sem internet.", font(5.5), wtxt, 4)):
        d.text((x0, H - mm(13) + i * mm(2.5)), line, font=font(5.5), fill=GREY)
    d.rectangle([0, H - 4, W, H], fill=TEAL)
    return img


def render_card_png(v: CardView, photo: bytes | None, qr_pngs: list[bytes]) -> bytes:
    front = render_front(v, photo)
    back = render_back(v, qr_pngs[0] if qr_pngs else None, len(qr_pngs))
    m, gap = mm(6), mm(6)
    sheet = Image.new("RGB", (front.width + 2 * m, 2 * front.height + gap + 2 * m), "white")
    sheet.paste(front, (m, m))
    sheet.paste(back, (m, m + front.height + gap))
    d = ImageDraw.Draw(sheet)
    for top in (m, m + front.height + gap):
        d.rectangle([m - 1, top - 1, m + front.width, top + front.height], outline="#9CA3AF", width=2)
    out = io.BytesIO()
    sheet.save(out, format="PNG", dpi=(DPI, DPI))
    return out.getvalue()


def render_lockscreen_png(v: CardView, qr_pngs: list[bytes]) -> bytes:
    """Papel de parede 9:16 (1080x1920) para tela de bloqueio com topo livre para o relógio."""
    W, H = 1080, 1920
    img = Image.new("RGB", (W, H), "#0B1324")
    d = ImageDraw.Draw(img)

    # Faixa discreta no topo (abaixo do relógio da tela de bloqueio, y=420)
    card_x, card_y, card_w, card_h = 64, 430, W - 128, 1340
    d.rounded_rectangle([card_x, card_y, card_x + card_w, card_y + card_h], radius=44, fill="#131E35", outline="#1F3356", width=3)

    # Cabeçalho vermelho de emergência
    d.rounded_rectangle([card_x, card_y, card_x + card_w, card_y + 116], radius=44, fill=RED)
    d.rectangle([card_x, card_y + 72, card_x + card_w, card_y + 116], fill=RED)
    _cross(d, card_x + 68, card_y + 58, 22, "white")
    d.text((card_x + 112, card_y + 58), "EMERGÊNCIA MÉDICA · MEDQR", font=font(9.5, True), fill="white", anchor="lm")

    # Nome + tipo sanguíneo
    y = card_y + 150
    for line in wrap(d, v.name, font(11, True), card_w - 250, 2):
        d.text((card_x + 48, y), line, font=font(11, True), fill="white")
        y += 58
    d.text((card_x + 48, y + 6), f"Nasc. {v.birth}" + (f" · {v.age} anos" if v.age is not None else ""), font=font(7.5), fill="#94A3B8")

    # Pílula de tipo sanguíneo à direita
    bx, by = card_x + card_w - 210, card_y + 148
    d.rounded_rectangle([bx, by, bx + 162, by + 112], radius=24, fill=RED)
    d.text((bx + 81, by + 56), v.blood, font=font(14, True), fill="white", anchor="mm")

    # Alergias (se houver) — altura dinâmica para evitar texto colado na borda inferior
    ay = card_y + 300
    if v.alerts:
        al_lines = wrap(d, ", ".join(v.alerts), font(7.2, True), card_w - 136, 2)
        box_h = 62 + len(al_lines) * 36 + 18
        d.rounded_rectangle([card_x + 44, ay, card_x + card_w - 44, ay + box_h], radius=22, fill="#3B1520", outline=RED, width=2)
        d.text((card_x + 68, ay + 22), "ALERGIAS:", font=font(6.8, True), fill="#FCA5A5")
        for i, line in enumerate(al_lines):
            d.text((card_x + 68, ay + 58 + i * 36), line, font=font(7.2, True), fill="white")
        ay += box_h + 24

    # QR Code centralizado com moldura branca limpa
    qr_box = 480
    qx = (W - qr_box) // 2
    qy = max(ay + 12, card_y + 465)
    d.rounded_rectangle([qx - 24, qy - 24, qx + qr_box + 24, qy + qr_box + 24], radius=32, fill="white")
    if qr_pngs and len(qr_pngs) == 1:
        q = Image.open(io.BytesIO(qr_pngs[0])).convert("RGB").resize((qr_box, qr_box), Image.LANCZOS)
        img.paste(q, (qx, qy))
    else:
        for i, line in enumerate(wrap(d, f"Ficha em {len(qr_pngs)} QR Codes. Use a folha completa.", font(8, True), qr_box - 40, 4)):
            d.text((qx + 20, qy + 160 + i * 42), line, font=font(8, True), fill=NAVY)

    # Contatos de emergência abaixo do QR (nome/parentesco + telefone em linhas próprias com wrap)
    cy = qy + qr_box + 52
    d.text((card_x + 48, cy), "CONTATOS DE EMERGÊNCIA", font=font(6.8, True), fill="#5EEAD4")
    cy += 42
    max_contact_w = card_w - 96
    if v.contacts:
        for label, phone in v.contacts[:2]:
            name_line = wrap(d, label, font(7.2, True), max_contact_w, 1)[0]
            phone_line = wrap(d, phone or "—", font(7.0), max_contact_w, 1)[0]
            d.text((card_x + 48, cy), name_line, font=font(7.2, True), fill="white")
            cy += 34
            d.text((card_x + 48, cy), phone_line, font=font(7.0), fill="#CBD5E1")
            cy += 46
    else:
        d.text((card_x + 48, cy), "Sem contatos cadastrados", font=font(7.2), fill="#94A3B8")

    d.text((W // 2, card_y + card_h - 40), "Escaneie o QR Code · Funciona 100% offline no MedQR", font=font(6.2), fill="#94A3B8", anchor="mm")
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def render_sticker_png(v: CardView, qr_pngs: list[bytes]) -> bytes:
    """Adesivo compacto 600x600 (50x50mm @ 300 DPI) para capacete, CNH ou capinha de celular."""
    S = 600
    img = Image.new("RGB", (S, S), "white")
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([8, 8, S - 8, S - 8], radius=32, fill=PAPER, outline=NAVY, width=6)

    # Faixa superior
    d.rounded_rectangle([8, 8, S - 8, 94], radius=32, fill=NAVY)
    d.rectangle([8, 56, S - 8, 94], fill=NAVY)
    _cross(d, 48, 51, 16, RED)
    d.text((78, 51), "EMERGÊNCIA MÉDICA", font=font(7.5, True), fill="white", anchor="lm")
    d.rounded_rectangle([S - 118, 22, S - 24, 80], radius=14, fill=RED)
    d.text((S - 71, 51), v.blood, font=font(8.5, True), fill="white", anchor="mm")

    # QR Code central grande
    qs = 350
    qx, qy = (S - qs) // 2, 104
    if qr_pngs and len(qr_pngs) == 1:
        q = Image.open(io.BytesIO(qr_pngs[0])).convert("RGB").resize((qs, qs), Image.LANCZOS)
        img.paste(q, (qx, qy))
    else:
        d.rounded_rectangle([qx, qy, qx + qs, qy + qs], radius=16, outline=NAVY, width=3)
        d.text((S // 2, qy + qs // 2), f"{len(qr_pngs)} QR Codes", font=font(9, True), fill=NAVY, anchor="mm")

    # Rodapé: titular + identificação explícita do contato de emergência + telefone
    d.text((S // 2, 480), wrap(d, v.name, font(6.8, True), S - 48, 1)[0], font=font(6.8, True), fill=NAVY, anchor="mm")
    if v.contacts and v.contacts[0][1]:
        c_label, c_phone = v.contacts[0]
        contact_hdr = wrap(d, f"Emergência: {c_label}", font(5.3, True), S - 48, 1)[0]
        phone_txt = wrap(d, c_phone, font(6.5, True), S - 48, 1)[0]
        d.text((S // 2, 514), contact_hdr, font=font(5.3, True), fill="#475569", anchor="mm")
        d.text((S // 2, 548), phone_txt, font=font(6.5, True), fill=RED, anchor="mm")
    else:
        d.text((S // 2, 532), "Escaneie para dados médicos", font=font(6.5, True), fill=RED, anchor="mm")
    d.rectangle([28, S - 18, S - 28, S - 10], fill=TEAL)

    out = io.BytesIO()
    img.save(out, format="PNG", dpi=(DPI, DPI))
    return out.getvalue()

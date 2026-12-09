import pytest

from app.schemas.person import QRRequest
from app.services.qr_service import QRVisualOptions, decode_qr_image, render_qr_png


@pytest.mark.parametrize(
    ("style", "eye_style", "fg", "grad", "logo"),
    [
        ("square", "square", "#000000", None, False),
        ("rounded", "rounded", "#14213D", "#0F766E", True),
        ("dots", "circle", "#14213D", "#D62839", True),
        ("classy", "rounded", "#0F766E", "#1D4ED8", True),
        ("dots", "square", "#1E293B", "#0F766E", False),
    ],
)
def test_styled_qr_codes_remain_100_percent_decodable(style, eye_style, fg, grad, logo):
    sample = "MQ1.G.a1b2c3.1.1.H4sIAAAAAAAAA1WMOw6AMAwE7-I1JLYdOyM34AwI6UBQ1Ag-4u4kSJR2dnbW6z2eI2gQ8N9w1gJ7T6sV9gM0iS6pTAAAAA"
    png, version = render_qr_png(
        sample,
        ecc="M",
        visual=QRVisualOptions(
            style=style,
            eye_style=eye_style,
            fg_color=fg,
            bg_color="#FFFFFF",
            gradient_color=grad,
            embed_logo=logo,
        ),
    )
    assert version >= 1
    assert png.startswith(b"\x89PNG\r\n\x1a\n")
    decoded = decode_qr_image(png)
    assert decoded == [sample], f"Falha ao decodificar estilo {style}/{eye_style} (logo={logo})"


def test_qr_request_rejects_invalid_hex_colors():
    with pytest.raises(ValueError):
        QRRequest(qr_fg_color="javascript:alert(1)")
    with pytest.raises(ValueError):
        QRRequest(qr_bg_color="#FFF")
    with pytest.raises(ValueError):
        QRRequest(qr_gradient_color="red")
    valid = QRRequest(
        qr_style="rounded",
        qr_eye_style="circle",
        qr_fg_color="#14213d",
        qr_bg_color="#ffffff",
        qr_gradient_color="#0f766e",
        embed_logo=True,
    )
    assert valid.qr_fg_color == "#14213D"
    assert valid.qr_gradient_color == "#0F766E"


def test_dense_styled_qr_inside_card_png_remains_decodable():
    """Regressão: QR denso (~760 chars) com degradê + logo dentro da carteira PNG deve ser 100% legível."""
    from app.services import card_data, image_service

    dense_text = "MQ1.G.a1b2c3.1.1." + ("AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_" * 20)[:745]
    png, _ = render_qr_png(
        dense_text,
        ecc="M",
        visual=QRVisualOptions(
            style="rounded",
            eye_style="rounded",
            fg_color="#14213D",
            bg_color="#FFFFFF",
            gradient_color="#0F766E",
            embed_logo=True,
        ),
    )
    sample_data = {
        "personal": {"full_name": "Larissa Exemplo", "birth_date": "1989-08-30"},
        "medical": {"blood_type": "O", "rh_factor": "+", "drug_allergies": ["Dipirona"]},
        "emergency_contacts": [{"name": "Contato", "relationship": "Marido", "phone": "27999999999"}],
    }
    card_png = image_service.render_card_png(card_data.card_view(sample_data), None, [png])
    assert decode_qr_image(card_png) == [dense_text]


def test_mq2_and_mq3_url_all_presets_decodable():
    """Garante que MQ2 e MQ3 com URL (#MQ...) decodificam em todos os estilos, incluindo dots + circle + logo."""
    from pathlib import Path

    fx_dir = Path(__file__).resolve().parents[2] / "shared" / "fixtures"
    for fx_name, max_ver in [("sample_qr_mq2.txt", 18), ("sample_qr_mq3.txt", 14)]:
        sample_url = "https://medqr.isolutionstech.com.br/ler#" + (fx_dir / fx_name).read_text(encoding="utf-8")
        for style, eye in [("square", "square"), ("rounded", "rounded"), ("dots", "circle"), ("classy", "rounded")]:
            png, ver = render_qr_png(
                sample_url,
                ecc="M",
                visual=QRVisualOptions(
                    style=style,
                    eye_style=eye,
                    fg_color="#14213D",
                    bg_color="#FFFFFF",
                    gradient_color="#D62839" if style == "dots" else "#0F766E",
                    embed_logo=style != "square",
                ),
            )
            assert ver <= max_ver
            assert decode_qr_image(png) == [sample_url]


def test_lockscreen_and_sticker_with_long_contacts_remain_decodable():
    """Regressão: tela de bloqueio e adesivo com alergias longas e contato com 2 telefones devem renderizar e decodificar."""
    from app.services import card_data, image_service, qr_service

    sample = {
        "personal": {"full_name": "Luzinete Leonel", "birth_date": "1969-10-24"},
        "medical": {
            "blood_type": "AB",
            "rh_factor": "+",
            "drug_allergies": ["Dipirona", "Ibuprofeno"],
            "food_allergies": ["Camarão"],
            "drug_intolerances": ["Dipirona"],
        },
        "emergency_contacts": [
            {"name": "Cleiton Leonel Creton", "relationship": "Filho", "phone": "27995772291", "alt_phone": "27989023822"},
            {"name": "Maria Aparecida Leonel", "relationship": "Irmã", "phone": "27999991111"},
        ],
    }
    vis = QRVisualOptions(style="rounded", eye_style="rounded", fg_color="#14213D", bg_color="#FFFFFF", gradient_color="#0F766E", embed_logo=True)
    s = qr_service.build_qr_set(sample, passphrase=None, allow_fragments=False, ecc="M", max_chars=900, reader_url="https://medqr.exemplo.com/ler", visual=vis)
    view = card_data.card_view(sample)
    lock_png = image_service.render_lockscreen_png(view, s.pngs)
    stick_png = image_service.render_sticker_png(view, s.pngs)
    assert decode_qr_image(lock_png) == s.texts
    assert decode_qr_image(stick_png) == s.texts

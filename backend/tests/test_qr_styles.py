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

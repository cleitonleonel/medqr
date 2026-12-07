import base64
import binascii

from fastapi import APIRouter, Depends, HTTPException

from app.core.config import get_settings
from app.models import User
from app.schemas.person import QRDecodeImageRequest, QRDecodeRequest
from app.services import qr_service
from app.services.compression_service import CompressionError
from app.services.crypto_service import DecryptionError
from app.utils.deps import get_current_user

router = APIRouter(prefix="/api/qr", tags=["qr"])


@router.post("/decode")
def decode(body: QRDecodeRequest, _: User = Depends(get_current_user)):
    """Complementar. A leitura offline real acontece no frontend, sem este endpoint."""
    try:
        payload, warnings = qr_service.reassemble(body.texts, body.passphrase)
    except (qr_service.QRFormatError, CompressionError, DecryptionError) as e:
        raise HTTPException(422, str(e)) from e
    return {"payload": payload, "warnings": warnings}


@router.post("/decode-image")
def decode_image(body: QRDecodeImageRequest, _: User = Depends(get_current_user)):
    try:
        raw = base64.b64decode(body.image_base64, validate=True)
    except (binascii.Error, ValueError) as e:
        raise HTTPException(422, "Imagem inválida.") from e
    if len(raw) > get_settings().max_photo_bytes:
        raise HTTPException(413, "Imagem maior que o limite permitido.")
    try:
        texts = qr_service.decode_qr_image(raw)
    except (ValueError, OSError) as e:
        raise HTTPException(422, "Imagem inválida.") from e
    if not texts:
        raise HTTPException(422, "Nenhum QR Code encontrado na imagem.")
    return {"texts": texts}

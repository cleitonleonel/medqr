import logging
import secrets
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database import get_db
from app.models import Person, User
from app.schemas.person import (
    PersonData,
    PersonList,
    PersonListItem,
    PersonOut,
    PublicLinkOut,
    QRFragmentOut,
    QRRequest,
    QRResult,
)
from app.services import card_data, image_service, pdf_service, qr_service
from app.services.audit_service import record_audit
from app.services.compression_service import to_json_bytes
from app.utils.deps import get_current_user

router = APIRouter(prefix="/api/persons", tags=["persons"])
log = logging.getLogger("medqr")  # nunca registrar conteúdo médico


def _photo_file(p: Person) -> Path | None:
    if not p.photo_path:
        return None
    base = Path(get_settings().upload_dir).resolve()
    target = (base / p.photo_path).resolve()
    if not target.is_relative_to(base):
        return None
    return target if target.is_file() else None


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _compute_status(d: PersonData) -> str:
    return "completo" if (d.medical.blood_type and d.emergency_contacts) else "incompleto"


def _out(p: Person) -> PersonOut:
    return PersonOut(
        id=p.id, full_name=p.full_name, blood_type=p.blood_type, status=p.status,
        has_photo=_photo_file(p) is not None, card_count=p.card_count, qr_count=p.qr_count,
        public_enabled=p.public_enabled, public_token=p.public_token,
        created_at=p.created_at, updated_at=p.updated_at, data=PersonData.model_validate(p.data),
    )


def _item(p: Person) -> PersonListItem:
    return PersonListItem(id=p.id, full_name=p.full_name, blood_type=p.blood_type, status=p.status,
                          has_photo=_photo_file(p) is not None, updated_at=p.updated_at)


def _blood(d: PersonData) -> str | None:
    return f"{d.medical.blood_type or ''}{d.medical.rh_factor or ''}" or None


def _get(db: Session, pid: int, user: User) -> Person:
    p = db.get(Person, pid)
    if not p or (user.role != "admin" and p.owner_id != user.id):
        raise HTTPException(404, "Cadastro não encontrado.")
    return p


def _dump(d: PersonData) -> dict:
    return d.model_dump(mode="json")


@router.post("", response_model=PersonOut, status_code=201)
def create_person(
    body: PersonData, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = Person(owner_id=user.id, full_name=body.personal.full_name, blood_type=_blood(body),
               status=_compute_status(body), data=_dump(body))
    db.add(p)
    db.flush()
    record_audit(db, "person.create", "person", user=user, target_id=p.id, request=request)
    db.commit()
    log.info("person created id=%s owner=%s", p.id, user.id)
    return _out(p)


@router.get("", response_model=PersonList)
def list_persons(
    q: str | None = Query(None, max_length=100),
    blood_type: str | None = Query(None, max_length=4),
    status_: str | None = Query(None, alias="status", pattern="^(completo|incompleto)$"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    qs = db.query(Person)
    if user.role != "admin":
        qs = qs.filter(Person.owner_id == user.id)
    if q:
        qs = qs.filter(func.lower(Person.full_name).like(f"%{_escape_like(q.lower())}%", escape="\\"))
    if blood_type:
        qs = qs.filter(Person.blood_type == blood_type)
    if status_:
        qs = qs.filter(Person.status == status_)
    total = qs.count()
    rows = qs.order_by(Person.updated_at.desc()).offset(skip).limit(limit).all()
    return PersonList(items=[_item(p) for p in rows], total=total)


@router.get("/{pid}", response_model=PersonOut)
def get_person(pid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _out(_get(db, pid, user))


@router.put("/{pid}", response_model=PersonOut)
def update_person(
    pid: int, body: PersonData, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = _get(db, pid, user)
    p.full_name, p.blood_type, p.status, p.data = body.personal.full_name, _blood(body), _compute_status(body), _dump(body)
    record_audit(db, "person.update", "person", user=user, target_id=p.id, request=request)
    db.commit()
    return _out(p)


@router.delete("/{pid}", status_code=204)
def delete_person(pid: int, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = _get(db, pid, user)
    f = _photo_file(p)
    record_audit(db, "person.delete", "person", user=user, target_id=p.id, request=request)
    db.delete(p)
    db.commit()
    if f:
        f.unlink(missing_ok=True)
    log.info("person deleted id=%s", pid)
    return Response(status_code=204)


# ------------------------------------------------------------------ foto
@router.post("/{pid}/photo", status_code=204)
async def upload_photo(pid: int, file: UploadFile = File(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = _get(db, pid, user)
    s = get_settings()
    raw = await file.read(s.max_photo_bytes + 1)
    if len(raw) > s.max_photo_bytes:
        raise HTTPException(413, "Foto maior que o limite permitido.")
    try:
        jpeg = image_service.process_photo(raw)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    Path(s.upload_dir).mkdir(parents=True, exist_ok=True)
    name = f"person_{p.id}.jpg"
    (Path(s.upload_dir) / name).write_bytes(jpeg)
    p.photo_path = name
    db.commit()
    return Response(status_code=204)


@router.get("/{pid}/photo")
def get_photo(pid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    f = _photo_file(_get(db, pid, user))
    if not f:
        raise HTTPException(404, "Sem foto.")
    return Response(f.read_bytes(), media_type="image/jpeg", headers={"Cache-Control": "private, no-store"})


@router.delete("/{pid}/photo", status_code=204)
def delete_photo(pid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = _get(db, pid, user)
    f = _photo_file(p)
    p.photo_path = None
    db.commit()
    if f:
        f.unlink(missing_ok=True)
    return Response(status_code=204)


# ------------------------------------------------------------------ QR / PDF / PNG
def _exclude_sections(req: QRRequest) -> set[str]:
    out: set[str] = set()
    if not req.include_medications:
        out.add("medications")
    if not req.include_professionals:
        out.add("professionals")
    if not req.include_additional_info:
        out.add("additional_info")
    if not req.include_vaccines:
        out.add("vaccines")
    if not req.include_health_plan:
        out.add("health_plan")
    return out


def _qrset(p: Person, req: QRRequest) -> qr_service.QRSet:
    if req.encrypt and not req.passphrase:
        raise HTTPException(422, "Informe uma senha (mín. 8 caracteres) para criptografar.")
    s = get_settings()
    visual = qr_service.QRVisualOptions(
        style=req.qr_style,
        eye_style=req.qr_eye_style,
        fg_color=req.qr_fg_color,
        bg_color=req.qr_bg_color,
        gradient_color=req.qr_gradient_color,
        embed_logo=req.embed_logo,
    )
    return qr_service.build_qr_set(
        p.data, passphrase=req.passphrase if req.encrypt else None,
        allow_fragments=req.allow_fragments, ecc=req.ecc, max_chars=s.qr_max_chars,
        reader_url=req.reader_url or s.qr_reader_base_url,
        exclude_sections=_exclude_sections(req),
        visual=visual,
    )


@router.post("/{pid}/generate-qr", response_model=QRResult)
def generate_qr(
    pid: int, req: QRRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    import base64

    p = _get(db, pid, user)
    s = _qrset(p, req)
    p.qr_count += len(s.pngs)
    record_audit(
        db, "person.generate_qr", "person", user=user, target_id=p.id, request=request,
        detail=f"fragments={len(s.pngs)} encrypted={s.encrypted}",
    )
    db.commit()
    frags = [
        QRFragmentOut(index=i + 1, total=len(s.pngs), chars=len(t), version=s.versions[i],
                      png_data_url="data:image/png;base64," + base64.b64encode(png).decode())
        for i, (t, png) in enumerate(zip(s.texts, s.pngs, strict=True))
    ]
    return QRResult(encrypted=s.encrypted, payload_chars=s.payload_chars, raw_json_bytes=s.raw_json_bytes,
                    gzip_bytes=s.gzip_bytes, fragments=frags)


@router.post("/{pid}/generate-pdf")
def generate_pdf(
    pid: int, req: QRRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = _get(db, pid, user)
    s = _qrset(p, req)
    photo = _photo_file(p)
    pdf = pdf_service.render_pdf(p.data, card_data.card_view(p.data), photo.read_bytes() if photo else None, s.pngs, s.encrypted)
    p.card_count += 1
    p.qr_count += len(s.pngs)
    record_audit(
        db, "person.generate_pdf", "person", user=user, target_id=p.id, request=request,
        detail=f"fragments={len(s.pngs)} encrypted={s.encrypted}",
    )
    db.commit()
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="carteira-medica-{p.id}.pdf"', "Cache-Control": "no-store"})


@router.post("/{pid}/generate-anamnesis-pdf")
def generate_anamnesis_pdf(
    pid: int, req: QRRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = _get(db, pid, user)
    s = _qrset(p, req)
    photo = _photo_file(p)
    pdf = pdf_service.render_anamnesis_pdf(
        p.data, card_data.card_view(p.data), photo.read_bytes() if photo else None, s.pngs, s.encrypted
    )
    p.card_count += 1
    p.qr_count += len(s.pngs)
    record_audit(
        db, "person.generate_anamnesis_pdf", "person", user=user, target_id=p.id, request=request,
        detail=f"fragments={len(s.pngs)} encrypted={s.encrypted}",
    )
    db.commit()
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="ficha-anamnese-{p.id}.pdf"', "Cache-Control": "no-store"})


@router.post("/{pid}/generate-png")
def generate_png(
    pid: int, req: QRRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = _get(db, pid, user)
    s = _qrset(p, req)
    photo = _photo_file(p)
    png = image_service.render_card_png(card_data.card_view(p.data), photo.read_bytes() if photo else None, s.pngs)
    p.card_count += 1
    p.qr_count += len(s.pngs)
    record_audit(
        db, "person.generate_png", "person", user=user, target_id=p.id, request=request,
        detail=f"fragments={len(s.pngs)} encrypted={s.encrypted}",
    )
    db.commit()
    return Response(png, media_type="image/png",
                    headers={"Content-Disposition": f'attachment; filename="carteira-medica-{p.id}.png"', "Cache-Control": "no-store"})


@router.get("/{pid}/export-json")
def export_json(
    pid: int,
    request: Request,
    kind: str = Query("full", pattern="^(full|payload)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = _get(db, pid, user)
    obj = p.data if kind == "full" else qr_service.build_payload(p.data)
    record_audit(db, "person.export_json", "person", user=user, target_id=p.id, request=request, detail=f"kind={kind}")
    db.commit()
    return Response(to_json_bytes(obj), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="medqr-{kind}-{p.id}.json"', "Cache-Control": "no-store"})


@router.post("/{pid}/generate-lockscreen")
def generate_lockscreen(
    pid: int, req: QRRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = _get(db, pid, user)
    s = _qrset(p, req)
    png = image_service.render_lockscreen_png(card_data.card_view(p.data), s.pngs)
    p.card_count += 1
    p.qr_count += len(s.pngs)
    record_audit(
        db, "person.generate_lockscreen", "person", user=user, target_id=p.id, request=request,
        detail=f"fragments={len(s.pngs)} encrypted={s.encrypted}",
    )
    db.commit()
    return Response(
        png,
        media_type="image/png",
        headers={"Content-Disposition": f'attachment; filename="tela-bloqueio-medqr-{p.id}.png"', "Cache-Control": "no-store"},
    )


@router.post("/{pid}/generate-sticker")
def generate_sticker(
    pid: int, req: QRRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = _get(db, pid, user)
    s = _qrset(p, req)
    png = image_service.render_sticker_png(card_data.card_view(p.data), s.pngs)
    p.card_count += 1
    p.qr_count += len(s.pngs)
    record_audit(
        db, "person.generate_sticker", "person", user=user, target_id=p.id, request=request,
        detail=f"fragments={len(s.pngs)} encrypted={s.encrypted}",
    )
    db.commit()
    return Response(
        png,
        media_type="image/png",
        headers={"Content-Disposition": f'attachment; filename="adesivo-medqr-{p.id}.png"', "Cache-Control": "no-store"},
    )


@router.post("/{pid}/public-link", response_model=PublicLinkOut)
def enable_or_rotate_public_link(
    pid: int,
    request: Request,
    rotate: bool = Query(False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = _get(db, pid, user)
    was_enabled = p.public_enabled
    if not p.public_token or rotate:
        p.public_token = secrets.token_urlsafe(32)
    p.public_enabled = True
    action = "person.public_link_rotate" if (was_enabled and rotate) else "person.public_link_enable"
    record_audit(db, action, "person", user=user, target_id=p.id, request=request)
    db.commit()
    return PublicLinkOut(public_enabled=p.public_enabled, public_token=p.public_token)


@router.delete("/{pid}/public-link", response_model=PublicLinkOut)
def revoke_public_link(
    pid: int, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = _get(db, pid, user)
    p.public_enabled = False
    p.public_token = None
    record_audit(db, "person.public_link_revoke", "person", user=user, target_id=p.id, request=request)
    db.commit()
    return PublicLinkOut(public_enabled=False, public_token=None)


@router.post("/{pid}/generate-dynamic-qr")
def generate_dynamic_qr(
    pid: int,
    request: Request,
    base_url: str = Query(..., min_length=8, max_length=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    p = _get(db, pid, user)
    if not (p.public_enabled and p.public_token):
        raise HTTPException(409, "Ative o link dinâmico antes de gerar o QR Code online.")
    cleaned = base_url.strip().rstrip("/")
    if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
        raise HTTPException(422, "URL base inválida.")
    url = f"{cleaned}/p/{p.public_token}"
    png, _ = qr_service.render_qr_png(
        url,
        ecc="M",
        visual=qr_service.QRVisualOptions(
            style="rounded",
            eye_style="rounded",
            fg_color="#14213D",
            bg_color="#FFFFFF",
            gradient_color="#0F766E",
            embed_logo=True,
        ),
    )
    p.qr_count += 1
    record_audit(db, "person.generate_dynamic_qr", "person", user=user, target_id=p.id, request=request)
    db.commit()
    return Response(
        png,
        media_type="image/png",
        headers={"Content-Disposition": f'attachment; filename="qr-dinamico-medqr-{p.id}.png"', "Cache-Control": "no-store"},
    )

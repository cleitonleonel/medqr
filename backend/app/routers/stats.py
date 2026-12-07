from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Person, User
from app.routers.persons import _item
from app.utils.deps import get_current_user

router = APIRouter(prefix="/api/stats", tags=["stats"])


@router.get("/dashboard")
def dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    base = db.query(Person)
    agg = db.query(func.count(Person.id), func.coalesce(func.sum(Person.card_count), 0),
                   func.coalesce(func.sum(Person.qr_count), 0))
    if user.role != "admin":
        base = base.filter(Person.owner_id == user.id)
        agg = agg.filter(Person.owner_id == user.id)
    totals = agg.one()
    incomplete = base.filter(Person.status == "incompleto").count()
    recent = base.order_by(Person.created_at.desc()).limit(5).all()
    return {"persons": totals[0], "cards": int(totals[1]), "qr_codes": int(totals[2]),
            "incomplete": incomplete, "recent": [_item(p).model_dump(mode="json") for p in recent]}

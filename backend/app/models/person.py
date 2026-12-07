from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base
from app.models.user import utcnow


class Person(Base):
    __tablename__ = "persons"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    full_name: Mapped[str] = mapped_column(String(200), index=True)
    blood_type: Mapped[str | None] = mapped_column(String(4), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(16), default="incompleto", index=True)
    photo_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Formulário completo validado (PersonData). JSON funciona em SQLite e PostgreSQL.
    data: Mapped[dict] = mapped_column(JSON)
    card_count: Mapped[int] = mapped_column(Integer, default=0)
    qr_count: Mapped[int] = mapped_column(Integer, default=0)
    # Modo híbrido opcional (desativado por padrão; token revogável de alta entropia)
    public_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    public_token: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

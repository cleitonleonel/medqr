import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=3, max_length=120)
    email: str = Field(min_length=5, max_length=160)
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=10, max_length=256)

    @field_validator("full_name")
    @classmethod
    def _clean_name(cls, v: str) -> str:
        c = v.strip()
        if len(c) < 3:
            raise ValueError("Informe seu nome completo.")
        return c

    @field_validator("email")
    @classmethod
    def _clean_email(cls, v: str) -> str:
        c = v.strip().lower()
        if not _EMAIL_RE.match(c):
            raise ValueError("Informe um e-mail válido.")
        return c


class RegisterOut(BaseModel):
    message: str
    username: str
    approval_status: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class GoogleLoginRequest(BaseModel):
    credential: str = Field(min_length=20, max_length=4096)


class GoogleLoginOut(BaseModel):
    status: Literal["ok", "pending"]
    access_token: str | None = None
    token_type: str = "bearer"
    message: str | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    full_name: str | None = None
    email: str | None = None
    role: str
    is_active: bool
    approval_status: str = "approved"
    created_at: datetime


class UserApprovalOut(BaseModel):
    user: UserOut
    email_sent: bool


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=10, max_length=256)
    role: Literal["admin", "operator"] = "operator"


class UserUpdate(BaseModel):
    role: Literal["admin", "operator"] | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=10, max_length=256)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=10, max_length=256)


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int | None
    username: str
    action: str
    target_type: str
    target_id: str | None
    ip: str | None
    detail: str | None
    created_at: datetime


class AuditLogList(BaseModel):
    items: list[AuditLogOut]
    total: int

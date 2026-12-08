import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Strict(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    @field_validator("*", mode="before")
    @classmethod
    def _blank_to_none(cls, v):
        return None if isinstance(v, str) and v.strip() == "" else v

    @field_validator("*", mode="after")
    @classmethod
    def _clean_str_lists(cls, v):
        if isinstance(v, list) and all(isinstance(i, str) for i in v):
            return [i.strip() for i in v if i and i.strip()]
        return v


def _valid_cpf(cpf: str) -> bool:
    d = [int(c) for c in cpf if c.isdigit()]
    if len(d) != 11 or len(set(d)) == 1:
        return False
    for n in (9, 10):
        s = sum(d[i] * (n + 1 - i) for i in range(n))
        if (s * 10 % 11) % 10 != d[n]:
            return False
    return True


class PersonalData(Strict):
    full_name: str = Field(min_length=2, max_length=200)
    birth_date: date | None = None
    cpf: str | None = Field(default=None, max_length=14)
    sex: Literal["F", "M", "O"] | None = None
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = Field(default=None, max_length=300)
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=2)
    health_plan: str | None = Field(default=None, max_length=120)
    health_plan_card: str | None = Field(default=None, max_length=60)
    sus_card: str | None = Field(default=None, max_length=25)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("cpf")
    @classmethod
    def _cpf(cls, v):
        if v is not None and not _valid_cpf(v):
            raise ValueError("CPF inválido")
        return v

    @field_validator("sus_card")
    @classmethod
    def _sus_card(cls, v):
        if v is not None:
            digits = "".join(c for c in v if c.isdigit())
            if len(digits) != 15:
                raise ValueError("Cartão SUS (CNS) deve conter 15 dígitos")
        return v

    @field_validator("birth_date")
    @classmethod
    def _birth(cls, v):
        if v is not None and (v > date.today() or v.year < 1900):
            raise ValueError("Data de nascimento inválida")
        return v

    @field_validator("state")
    @classmethod
    def _uf(cls, v):
        return v.upper() if v else v


class MedicalData(Strict):
    blood_type: Literal["A", "B", "AB", "O"] | None = None
    rh_factor: Literal["+", "-"] | None = None
    drug_allergies: list[str] = Field(default_factory=list, max_length=50)
    food_allergies: list[str] = Field(default_factory=list, max_length=50)
    drug_intolerances: list[str] = Field(default_factory=list, max_length=50)
    chronic_diseases: list[str] = Field(default_factory=list, max_length=50)
    neurological_conditions: list[str] = Field(default_factory=list, max_length=50)
    cardiovascular_conditions: list[str] = Field(default_factory=list, max_length=50)
    respiratory_conditions: list[str] = Field(default_factory=list, max_length=50)
    ongoing_treatments: list[str] = Field(default_factory=list, max_length=50)
    implants: list[str] = Field(default_factory=list, max_length=50)
    surgeries: list[str] = Field(default_factory=list, max_length=50)
    hospitalizations: list[str] = Field(default_factory=list, max_length=50)
    seizures: str | None = Field(default=None, max_length=500)
    other_conditions: list[str] = Field(default_factory=list, max_length=50)
    vaccines: list[str] = Field(default_factory=list, max_length=50)
    organ_donor: Literal["sim", "nao", "nao_informado"] | None = None
    advance_directives: str | None = Field(default=None, max_length=500)


class Medication(Strict):
    name: str = Field(min_length=1, max_length=120)
    dosage: str | None = Field(default=None, max_length=60)
    presentation: str | None = Field(default=None, max_length=60)
    time: str | None = Field(default=None, max_length=60)
    posology: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=300)


class EmergencyContact(Strict):
    name: str = Field(min_length=1, max_length=120)
    relationship: str | None = Field(default=None, max_length=60)
    phone: str | None = Field(default=None, max_length=30)
    alt_phone: str | None = Field(default=None, max_length=30)


class Professional(Strict):
    name: str = Field(min_length=1, max_length=120)
    specialty: str | None = Field(default=None, max_length=80)
    phone: str | None = Field(default=None, max_length=30)
    institution: str | None = Field(default=None, max_length=120)


class PersonData(Strict):
    personal: PersonalData
    medical: MedicalData = Field(default_factory=MedicalData)
    medications: list[Medication] = Field(default_factory=list, max_length=50)
    emergency_contacts: list[EmergencyContact] = Field(default_factory=list, max_length=20)
    professionals: list[Professional] = Field(default_factory=list, max_length=20)
    additional_info: str | None = Field(default=None, max_length=3000)


class PersonOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    blood_type: str | None
    status: str
    has_photo: bool
    card_count: int
    qr_count: int
    public_enabled: bool = False
    public_token: str | None = None
    created_at: datetime
    updated_at: datetime
    data: PersonData


class PublicLinkOut(BaseModel):
    public_enabled: bool
    public_token: str | None = None


class PersonListItem(BaseModel):
    id: int
    full_name: str
    blood_type: str | None
    status: str
    has_photo: bool
    updated_at: datetime


class PersonList(BaseModel):
    items: list[PersonListItem]
    total: int


_HEX_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")


class QRRequest(BaseModel):
    encrypt: bool = False
    passphrase: str | None = Field(default=None, min_length=8, max_length=128)
    allow_fragments: bool = False
    ecc: Literal["L", "M", "Q"] = "M"
    reader_url: str | None = Field(default=None, max_length=200)
    # Privacidade granular: campos vitais (sangue, alergias, condições, emergência) sempre vão no QR.
    include_medications: bool = True
    include_professionals: bool = True
    include_additional_info: bool = True
    include_vaccines: bool = True
    include_health_plan: bool = True
    # Personalização visual do QR Code (estilo QRFY / ME-QR)
    qr_style: Literal["square", "rounded", "dots", "classy"] = "square"
    qr_eye_style: Literal["square", "rounded", "circle"] = "square"
    qr_fg_color: str = "#000000"
    qr_bg_color: str = "#FFFFFF"
    qr_gradient_color: str | None = None
    embed_logo: bool = False

    @field_validator("qr_fg_color", "qr_bg_color")
    @classmethod
    def _hex_required(cls, v: str) -> str:
        c = v.strip()
        if not _HEX_COLOR.match(c):
            raise ValueError("Cor deve estar no formato hexadecimal #RRGGBB.")
        return c.upper()

    @field_validator("qr_gradient_color")
    @classmethod
    def _hex_optional(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        c = v.strip()
        if not _HEX_COLOR.match(c):
            raise ValueError("Cor do degradê deve estar no formato hexadecimal #RRGGBB.")
        return c.upper()

    @field_validator("reader_url")
    @classmethod
    def _reader_url(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip().rstrip("#")
        if not cleaned:
            return None
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")) or "#" in cleaned:
            raise ValueError("URL do leitor deve começar com http:// ou https:// e não conter '#'.")
        return cleaned


class QRFragmentOut(BaseModel):
    index: int
    total: int
    chars: int
    version: int
    png_data_url: str


class QRResult(BaseModel):
    encrypted: bool
    payload_chars: int
    raw_json_bytes: int
    gzip_bytes: int
    fragments: list[QRFragmentOut]


class QRDecodeRequest(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=50)
    passphrase: str | None = None


class QRDecodeImageRequest(BaseModel):
    image_base64: str = Field(min_length=1, max_length=7_000_000)

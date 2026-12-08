from dataclasses import dataclass, field
from datetime import date


def fmt_date(iso: str | None) -> str:
    if not iso:
        return "—"
    try:
        return date.fromisoformat(iso).strftime("%d/%m/%Y")
    except ValueError:
        return iso


def calc_age(iso: str | None) -> int | None:
    try:
        b = date.fromisoformat(iso or "")
    except ValueError:
        return None
    t = date.today()
    return t.year - b.year - ((t.month, t.day) < (b.month, b.day))


@dataclass
class CardView:
    name: str
    birth: str
    age: int | None
    blood: str
    alerts: list[str]
    conditions: list[str]
    medications: list[str]
    contacts: list[tuple[str, str]]  # (nome (parentesco), telefone)
    initials: str = ""
    full: dict = field(default_factory=dict)


def card_view(data: dict) -> CardView:
    p, m = data["personal"], data.get("medical") or {}
    blood = f"{m.get('blood_type') or ''}{m.get('rh_factor') or ''}" or "—"
    alerts = [f"{a}" for a in (m.get("drug_allergies") or [])]
    alerts += [f"{a} (alim.)" for a in (m.get("food_allergies") or [])]
    alerts += [f"{a} (intol.)" for a in (m.get("drug_intolerances") or [])]
    conds = []
    for k in ("chronic_diseases", "neurological_conditions", "cardiovascular_conditions",
              "respiratory_conditions", "ongoing_treatments", "implants", "other_conditions"):
        conds += m.get(k) or []
    if m.get("seizures"):
        conds.append("Convulsões")
    meds = []
    for md in data.get("medications") or []:
        meds.append(" ".join(x for x in (md["name"], md.get("dosage"), md.get("posology")) if x))
    contacts = []
    for c in data.get("emergency_contacts") or []:
        label = c["name"] + (f" ({c['relationship']})" if c.get("relationship") else "")
        contacts.append((label, " / ".join(x for x in (c.get("phone"), c.get("alt_phone")) if x)))
    words = [w for w in p["full_name"].split() if w]
    initials = (words[0][0] + (words[-1][0] if len(words) > 1 else "")).upper() if words else "?"
    return CardView(p["full_name"], fmt_date(p.get("birth_date")), calc_age(p.get("birth_date")),
                    blood, alerts, conds, meds, contacts, initials, data)

import os
import tempfile

_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_tmp}/test.db"
os.environ["UPLOAD_DIR"] = f"{_tmp}/uploads"
os.environ["SECRET_KEY"] = "test-secret-key-with-at-least-thirty-two-bytes-length"
os.environ["ADMIN_PASSWORD"] = "senha-admin-123"
os.environ["LOGIN_MAX_FAILURES"] = "3"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app, ensure_admin  # noqa: E402

SAMPLE = {
    "personal": {"full_name": "José da Conceição Ñandú", "birth_date": "1990-01-01", "sex": "M",
                 "phone": "(27) 99999-0000", "city": "Vitória", "state": "es"},
    "medical": {"blood_type": "O", "rh_factor": "+", "drug_allergies": ["Dipirona", " ", "Penicilina"],
                "chronic_diseases": ["Diabetes tipo 2"], "seizures": "Uma crise em 2015"},
    "medications": [{"name": "Losartana", "dosage": "50 mg", "posology": "1-0-1"}],
    "emergency_contacts": [{"name": "Maria", "relationship": "Esposa", "phone": "27999999999"}],
    "professionals": [{"name": "Dra. Ana", "specialty": "Cardiologia"}],
    "additional_info": "Usa marca-passo. Atenção ç ã é ü — 日本語",
}


@pytest.fixture(autouse=True)
def _db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    ensure_admin()
    from app.routers import auth as auth_router
    auth_router._failures.clear()
    auth_router._ip_failures.clear()
    yield


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def auth(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "senha-admin-123"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def sample():
    import copy
    return copy.deepcopy(SAMPLE)

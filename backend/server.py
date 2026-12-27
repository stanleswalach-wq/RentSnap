import asyncio
import hashlib
import json
import os
import re
import urllib.request
import uuid
import logging
from contextlib import suppress, asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional

import bcrypt
import jwt
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from fastapi import BackgroundTasks, Depends, FastAPI, APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse, Response as RawResponse
from pydantic import BaseModel, ConfigDict, Field, EmailStr
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware
import secrets
from html import escape as html_escape

from pdf_documents import (
    generate_account_export_pdf,
    generate_annex_pdf,
    generate_deposit_pdf,
    generate_deposit_settlement_pdf,
    generate_lease_pdf,
    generate_payment_demand_pdf,
    generate_protocol_pdf,
    generate_rent_increase_pdf,
    generate_termination_pdf,
    generate_utilities_pdf,
    generate_notary_pack_pdf,
    generate_vacate_demand_pdf,
    generate_property_report_pdf,
)

# Zmienne globalne na klienta i bazę danych
client: Optional[AsyncIOMotorClient] = None
db = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global client, db
    mongo_url = os.environ.get("MONGO_URL")
    db_name = os.environ.get("DB_NAME", "rentsnap_db")
    
    if not mongo_url:
        raise ValueError("Brak zdefiniowanej zmiennej środowiskowej MONGO_URL!")
    
    client = AsyncIOMotorClient(mongo_url, serverSelectionTimeoutMS=5000)
    db = client[db_name]
    
    try:
        await client.admin.command("ping")
        logging.getLogger(__name__).info("Sukces: Połączono z bazą danych MongoDB Atlas.")
    except Exception as exc:
        logging.getLogger(__name__).error("Ostrzeżenie: Błąd połączenia z MongoDB przy starcie: %s", exc)

    app.state.index_task = asyncio.create_task(ensure_indexes())
    app.state.reminder_task = None
    if os.environ.get("REMINDERS_ENABLED", "1") != "0":
        app.state.reminder_task = asyncio.create_task(_reminder_loop())

    yield

    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    if app.state.reminder_task:
        app.state.reminder_task.cancel()
        with suppress(asyncio.CancelledError):
            await app.state.reminder_task
    if client:
        client.close()
        logging.getLogger(__name__).info("Zamknięto połączenie z MongoDB.")

app = FastAPI(lifespan=lifespan)

JWT_ALGORITHM = "HS256"

def get_jwt_secret() -> str:
    return os.environ["JWT_SECRET"]

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))

def create_access_token(user_id: str, email: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "iat": int(now.timestamp()),
        "exp": now + timedelta(minutes=60),
        "type": "access",
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def create_refresh_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "iat": int(now.timestamp()),
        "exp": now + timedelta(days=7),
        "type": "refresh",
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def _token_revoked(payload: dict, user: dict) -> bool:
    """Token wystawiony przed ostatnią zmianą hasła jest nieważny (wylogowanie z innych urządzeń)."""
    changed = user.get("password_changed_at")
    return bool(changed) and int(payload.get("iat", 0)) < int(changed)

INDEXES = {
    "users": [IndexModel([("email", ASCENDING)], name="email", unique=True)],
    "properties": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
        IndexModel([("tenant_portal.token_hash", ASCENDING)], name="tenant_portal_token", sparse=True),
    ],
    "leads": [IndexModel([("created_at", DESCENDING)], name="created_desc")],
    "reminders": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("due_date", ASCENDING)], name="user_due"),
    ],
    "rent_payments": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("property_id", ASCENDING), ("period", ASCENDING)], name="prop_period", unique=True),
        IndexModel([("user_id", ASCENDING), ("paid_date", ASCENDING)], name="user_paid"),
        IndexModel([("token_hashes", ASCENDING)], name="token_hashes", sparse=True),
    ],
    "meter_readings": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("property_id", ASCENDING), ("date", ASCENDING)], name="prop_date", unique=True),
        IndexModel([("user_id", ASCENDING)], name="user_id"),
    ],
    "tenant_reports": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("property_id", ASCENDING), ("created_at", DESCENDING)], name="prop_created"),
        IndexModel([("user_id", ASCENDING)], name="user_id"),
    ],
    "login_attempts": [
        IndexModel([("identifier", ASCENDING)], name="identifier"),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "email_verifications": [
        IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True),
        IndexModel([("user_id", ASCENDING)], name="user_id"),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "password_resets": [
        IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
}

async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logging.getLogger(__name__).error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)

# CORS - dozwolone domeny
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://rent-snap-six.vercel.app",
        "https://lokumpdf.pl",
        "https://www.lokumpdf.pl",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_router = APIRouter(prefix="/api")

# ---------------- Auth ----------------

class RegisterIn(BaseModel):
    name: str
    email: str
    password: str
    # „Skąd o nas wiesz?” - pytanie nieobowiązkowe
    heard_from: Optional[str] = None
    heard_from_other: Optional[str] = None

# ---- Walidacja e-maila i hasła ----

_EMAIL_RE = re.compile(r"^[^@\s]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$")

POPULAR_EMAIL_DOMAINS = [
    "gmail.com", "wp.pl", "o2.pl", "onet.pl", "onet.eu", "interia.pl", "interia.eu", "op.pl",
    "poczta.fm", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "protonmail.com",
    "proton.me", "tlen.pl", "gazeta.pl", "vp.pl", "live.com", "buziaczek.pl",
]

def _edit_distance(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]

def suggest_email_domain(domain: str):
    """Zwraca popularną domenę, jeśli podana wygląda na jej literówkę (np. gmial.com), inaczej None."""
    domain = domain.lower()
    if domain in POPULAR_EMAIL_DOMAINS:
        return None
    for pop in POPULAR_EMAIL_DOMAINS:
        if domain.startswith(pop + "."):          # np. gmail.com.pl
            return pop
    if domain.count(".") != 1:
        return None
    label = domain.split(".")[0]
    for pop in POPULAR_EMAIL_DOMAINS:
        pop_label = pop.split(".")[0]
        if len(pop) <= 5:
            # krótkie domeny (wp.pl, o2.pl, op.pl): tylko ucięcie końcówki (wp.p) albo ta sama nazwa z inną końcówką (wp.com)
            if pop.startswith(domain) or label == pop_label:
                return pop
            continue
        if _edit_distance(domain, pop) <= 2:   # np. gmial.com, gmail.con
            return pop
        if len(pop_label) >= 4 and _edit_distance(label, pop_label) <= 1:   # np. gmai.pl, gmail.pl
            return pop
    return None

def validate_email_or_raise(email: str) -> None:
    if len(email) > 254 or not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Podaj poprawny adres e-mail.")
    domain = email.rsplit("@", 1)[1]
    suggestion = suggest_email_domain(domain)
    if suggestion:
        raise HTTPException(
            status_code=400,
            detail=f"Sprawdź adres e-mail: domena „{domain}” wygląda na literówkę. Czy chodziło o @{suggestion}?",
        )

def validate_password_or_raise(password: str) -> None:
    problems = []
    if len(password) < 8:
        problems.append("min. 8 znaków")
    if not any(c.islower() for c in password):
        problems.append("małą literę")
    if not any(c.isupper() for c in password):
        problems.append("dużą literę")
    if not any(c.isdigit() for c in password):
        problems.append("cyfrę")
    if not any(not c.isalnum() and not c.isspace() for c in password):
        problems.append("znak specjalny (np. ! ? # @)")
    if len(password.encode("utf-8")) > 72:
        raise HTTPException(status_code=400, detail="Hasło jest za długie (maks. 72 znaki).")
    if problems:
        raise HTTPException(status_code=400, detail="Hasło musi zawierać: " + ", ".join(problems) + ".")

class LoginIn(BaseModel):
    email: str
    password: str

async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    if _token_revoked(payload, user):
        raise HTTPException(status_code=401, detail="Sesja wygasła po zmianie hasła. Zaloguj się ponownie.")
    user.pop("password_changed_at", None)
    return user

async def get_verified_user(user: dict = Depends(get_current_user)) -> dict:
    # Konta bez pola email_verified (założone przed wprowadzeniem potwierdzania) traktujemy jak potwierdzone.
    if user.get("email_verified") is False:
        raise HTTPException(status_code=403, detail="Potwierdź adres e-mail, aby generować dokumenty. Link wysłaliśmy na Twój adres.")
    return user

# ---------------- Plany ----------------
# Limity działają dopiero po ustawieniu PAID_PLANS_ENABLED=1 na serwerze.
# Do tego czasu każde konto ma pełny dostęp (bezpłatna wersja testowa).
# Płatny plan na koncie: plan="premium" oraz plan_until (data ISO, UTC).
START_MAX_PROPERTIES = 1
PREMIUM_MAX_PROPERTIES = 5
START_MAX_REMINDERS = 2

def _plans_enabled() -> bool:
    return os.environ.get("PAID_PLANS_ENABLED", "0") == "1"

def _has_active_premium(user: dict) -> bool:
    if user.get("plan") != "premium":
        return False
    try:
        until = datetime.fromisoformat(str(user.get("plan_until") or ""))
    except ValueError:
        return False
    if until.tzinfo is None:
        until = until.replace(tzinfo=timezone.utc)
    return until > datetime.now(timezone.utc)

def _has_full_access(user: dict) -> bool:
    return not _plans_enabled() or _has_active_premium(user)

def _plan_label(user: dict) -> str:
    if _has_active_premium(user):
        return "Wynajmujący"
    return "Start" if _plans_enabled() else "Testowy"

def _require_premium(user: dict, feature: str) -> None:
    if not _has_full_access(user):
        raise HTTPException(status_code=402, detail=f"{feature}: ta funkcja jest dostępna w planie Wynajmujący.")

async def _check_property_limit(user: dict) -> None:
    if not _plans_enabled():
        return
    premium = _has_active_premium(user)
    limit = PREMIUM_MAX_PROPERTIES if premium else START_MAX_PROPERTIES
    if await db.properties.count_documents({"user_id": user["id"]}) >= limit:
        raise HTTPException(status_code=402, detail=(
            f"Plan Wynajmujący obejmuje do {PREMIUM_MAX_PROPERTIES} lokali." if premium
            else f"Plan Start obejmuje {START_MAX_PROPERTIES} lokal. W planie Wynajmujący dodasz do {PREMIUM_MAX_PROPERTIES} lokali."))

async def _check_reminder_limit(user: dict) -> None:
    if _has_full_access(user):
        return
    if await db.reminders.count_documents({"user_id": user["id"], "done": {"$ne": True}}) >= START_MAX_REMINDERS:
        raise HTTPException(status_code=402, detail=(
            f"Plan Start obejmuje {START_MAX_REMINDERS} aktywne przypomnienia. Więcej ustawisz w planie Wynajmujący."))

def _set_auth_cookies(response: Response, user_id: str, email: str) -> None:
    response.set_cookie("access_token", create_access_token(user_id, email),
                        httponly=True, secure=True, samesite="none", max_age=3600, path="/")
    response.set_cookie("refresh_token", create_refresh_token(user_id),
                        httponly=True, secure=True, samesite="none", max_age=604800, path="/")

@api_router.post("/auth/register")
async def register(data: RegisterIn, response: Response, background_tasks: BackgroundTasks):
    email = data.email.strip().lower()
    validate_email_or_raise(email)
    validate_password_or_raise(data.password)
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Ten adres e-mail jest już zajęty")
    user = {
        "id": str(uuid.uuid4()),
        "name": data.name.strip(),
        "email": email,
        "password_hash": hash_password(data.password),
        "role": "user",
        "plan": "trial",
        "email_verified": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    heard_from = (data.heard_from or "").strip()[:120]
    if heard_from:
        user["heard_from"] = heard_from
        heard_from_other = (data.heard_from_other or "").strip()[:120]
        if heard_from == "Inne" and heard_from_other:
            user["heard_from_other"] = heard_from_other
    await db.users.insert_one(user)
    _set_auth_cookies(response, user["id"], email)
    token = await _create_verification_token(user["id"], email)
    background_tasks.add_task(
        _send_email_sync, email, "Potwierdź adres e-mail - LOKUM.PDF",
        _verification_email_html(user["name"], _verification_link(token), welcome=True),
    )
    return {**{k: v for k, v in user.items() if k not in ("password_hash", "_id")}, "plan_label": _plan_label(user)}

@api_router.post("/auth/login")
async def login(data: LoginIn, request: Request, response: Response):
    email = data.email.strip().lower()
    identifier = f"{request.client.host if request.client else 'unknown'}:{email}"
    attempt = await db.login_attempts.find_one({"identifier": identifier})
    if attempt and attempt.get("count", 0) >= 5:
        locked_until = attempt.get("locked_until")
        if locked_until and datetime.fromisoformat(locked_until) > datetime.now(timezone.utc):
            raise HTTPException(status_code=429, detail="Zbyt wiele prób logowania. Spróbuj za 15 minut.")
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(data.password, user["password_hash"]):
        await db.login_attempts.update_one(
            {"identifier": identifier},
            {"$inc": {"count": 1},
             "$set": {"locked_until": (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat(),
                      "expires_at": datetime.now(timezone.utc) + timedelta(hours=24)}},
            upsert=True,
        )
        raise HTTPException(status_code=401, detail="Nieprawidłowy e-mail lub hasło")
    await db.login_attempts.delete_one({"identifier": identifier})
    _set_auth_cookies(response, user["id"], email)
    return {**{k: v for k, v in user.items() if k not in ("password_hash", "_id")}, "plan_label": _plan_label(user)}

@api_router.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/", secure=True, samesite="none")
    response.delete_cookie("refresh_token", path="/", secure=True, samesite="none")
    return {"ok": True}

@api_router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return {**user, "plan_label": _plan_label(user)}

@api_router.post("/auth/refresh")
async def refresh(request: Request, response: Response):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid token type")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
    if not user or _token_revoked(payload, user):
        raise HTTPException(status_code=401, detail="Not authenticated")
    response.set_cookie("access_token", create_access_token(user["id"], user["email"]),
                        httponly=True, secure=True, samesite="none", max_age=3600, path="/")
    return {"ok": True}

# ---------------- Leads (landing form) ----------------

class LeadIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    email: EmailStr
    user_type: str = Field(max_length=100)
    message: Optional[str] = Field("", max_length=2000)

@api_router.post("/leads")
async def create_lead(data: LeadIn):
    doc = {
        "id": str(uuid.uuid4()),
        "name": data.name.strip(),
        "email": data.email.strip().lower(),
        "user_type": data.user_type,
        "message": (data.message or "").strip(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.leads.insert_one(doc)
    return {"ok": True, "id": doc["id"]}

# ---------------- Properties ----------------

# Pola tekstowe karty lokalu (poza adresem, najemcą i czynszem). Nazwy części pokrywają się z polami protokołu.
PROPERTY_TEXT_FIELDS = [
    "city", "area", "rooms", "kw", "deposit",
    "elec_num", "water_cold_num", "water_hot_num", "gas_num",
    "furniture", "appliances", "keys_count", "remotes_count",
    "walls", "floors", "doors_windows", "installations",
    "tenant_phone", "tenant_email", "tenant_address", "tenant_account",
]

class PropertyIn(BaseModel):
    address: str
    tenant: Optional[str] = ""
    rent: Optional[str] = "0"
    city: Optional[str] = ""
    area: Optional[str] = ""
    rooms: Optional[str] = ""
    kw: Optional[str] = ""
    deposit: Optional[str] = ""
    elec_num: Optional[str] = ""
    water_cold_num: Optional[str] = ""
    water_hot_num: Optional[str] = ""
    gas_num: Optional[str] = ""
    furniture: Optional[str] = ""
    appliances: Optional[str] = ""
    keys_count: Optional[str] = ""
    remotes_count: Optional[str] = ""
    walls: Optional[str] = ""
    floors: Optional[str] = ""
    doors_windows: Optional[str] = ""
    installations: Optional[str] = ""
    tenant_phone: Optional[str] = ""
    tenant_email: Optional[str] = ""
    tenant_address: Optional[str] = ""
    tenant_account: Optional[str] = ""

class PropertyOut(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    address: str
    tenant: str
    rent: str
    created_at: str
    city: str = ""
    area: str = ""
    rooms: str = ""
    kw: str = ""
    deposit: str = ""
    elec_num: str = ""
    water_cold_num: str = ""
    water_hot_num: str = ""
    gas_num: str = ""
    furniture: str = ""
    appliances: str = ""
    keys_count: str = ""
    remotes_count: str = ""
    walls: str = ""
    floors: str = ""
    doors_windows: str = ""
    installations: str = ""
    tenant_phone: str = ""
    tenant_email: str = ""
    tenant_address: str = ""
    tenant_account: str = ""
    lease_terms: Optional[dict] = None

def _clean_property_fields(data: PropertyIn) -> dict:
    fields = {
        "address": data.address.strip()[:300],
        "tenant": data.tenant.strip()[:200] if data.tenant and data.tenant.strip() else "Brak najemcy",
        "rent": data.rent.strip()[:50] if data.rent and data.rent.strip() else "0",
    }
    for name in PROPERTY_TEXT_FIELDS:
        fields[name] = (getattr(data, name, "") or "").strip()[:2000]
    return fields

@api_router.get("/properties", response_model=List[PropertyOut])
async def list_properties(user: dict = Depends(get_current_user)):
    docs = await db.properties.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return docs

@api_router.post("/properties", response_model=PropertyOut)
async def create_property(data: PropertyIn, user: dict = Depends(get_current_user)):
    if not data.address.strip():
        raise HTTPException(status_code=400, detail="Adres lokalu jest wymagany")
    await _check_property_limit(user)
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        **_clean_property_fields(data),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.properties.insert_one(doc)
    return {k: v for k, v in doc.items() if k not in ("user_id", "_id")}

@api_router.put("/properties/{prop_id}", response_model=PropertyOut)
async def update_property(prop_id: str, data: PropertyIn, user: dict = Depends(get_current_user)):
    if not data.address.strip():
        raise HTTPException(status_code=400, detail="Adres lokalu jest wymagany")
    result = await db.properties.find_one_and_update(
        {"id": prop_id, "user_id": user["id"]},
        {"$set": _clean_property_fields(data)},
        projection={"_id": 0, "user_id": 0},
        return_document=True,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Nie znaleziono lokalu")
    return result

# Warunki umowy zapamiętane w karcie lokalu (do skopiowania przy kolejnym najemcy).
# Nie zawierają dat, danych najemcy, podpisów ani lokalu zastępczego.
class CustomClauseIn(BaseModel):
    key: str
    label: str

class LeaseTermsIn(BaseModel):
    rent_amount: str = ""
    deposit_amount: str = ""
    payment_day: str = ""
    media_mode: str = "direct"
    media_advance: str = ""
    admin_mode: str = "landlord"
    notice_months: str = "1"
    smoking_penalty: str = "1000"
    persons_count: str = ""
    occasional: bool = False
    clauses: Dict[str, bool] = Field(default_factory=dict)
    custom_clauses: List[CustomClauseIn] = Field(default_factory=list)

@api_router.put("/properties/{prop_id}/lease-terms")
async def save_lease_terms(prop_id: str, data: LeaseTermsIn, user: dict = Depends(get_current_user)):
    terms = {
        k: (getattr(data, k) or "").strip()[:100]
        for k in ("rent_amount", "deposit_amount", "payment_day", "media_mode", "media_advance",
                  "admin_mode", "notice_months", "smoking_penalty", "persons_count")
    }
    terms["occasional"] = bool(data.occasional)
    terms["clauses"] = {str(k)[:60]: bool(v) for k, v in list(data.clauses.items())[:60]}
    terms["custom_clauses"] = [
        {"key": c.key.strip()[:60], "label": c.label.strip()[:500]}
        for c in data.custom_clauses[:30] if c.key.strip() and c.label.strip()
    ]
    result = await db.properties.update_one(
        {"id": prop_id, "user_id": user["id"]}, {"$set": {"lease_terms": terms}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Nie znaleziono lokalu")
    return {"ok": True}

@api_router.delete("/properties/{prop_id}")
async def delete_property(prop_id: str, user: dict = Depends(get_current_user)):
    result = await db.properties.delete_one({"id": prop_id, "user_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Nie znaleziono lokalu")
    await db.rent_payments.delete_many({"property_id": prop_id, "user_id": user["id"]})
    await db.meter_readings.delete_many({"property_id": prop_id, "user_id": user["id"]})
    await db.tenant_reports.delete_many({"property_id": prop_id, "user_id": user["id"]})
    return {"ok": True}

# ---------------- Stany liczników i teczka lokalu ----------------

METER_KEYS = ("elec", "water_cold", "water_hot", "gas")
METER_LABELS = {"elec": "prąd", "water_cold": "woda zimna", "water_hot": "woda ciepła", "gas": "gaz"}
METER_MAX_PER_PROPERTY = 600

class MeterReadingIn(BaseModel):
    date: str
    elec: Optional[str] = ""
    water_cold: Optional[str] = ""
    water_hot: Optional[str] = ""
    gas: Optional[str] = ""
    note: Optional[str] = Field("", max_length=300)

def _parse_meter(value, label: str) -> Optional[float]:
    s = re.sub(r"[\s\u00a0]", "", str(value or "")).replace(",", ".")
    if not s:
        return None
    if not re.fullmatch(r"\d{1,9}(\.\d{1,4})?", s):
        raise HTTPException(status_code=400, detail=f"Nieprawidłowy stan licznika ({label}). Wpisz liczbę, np. 1234,5.")
    return float(s)

def _with_usage(readings: List[dict]) -> List[dict]:
    """Dla każdego odczytu: zużycie od poprzedniego odczytu tego samego licznika. Zwraca od najnowszego."""
    ordered = sorted(readings, key=lambda r: (r["date"], r.get("created_at", "")))
    last: Dict[str, float] = {}
    out = []
    for r in ordered:
        usage, decreased = {}, []
        for k in METER_KEYS:
            v = r.get(k)
            if v is None:
                continue
            if k in last:
                diff = round(v - last[k], 4)
                if diff < 0:
                    decreased.append(k)
                else:
                    usage[k] = diff
            last[k] = v
        out.append({**r, "usage": usage, "decreased": decreased})
    return list(reversed(out))

async def _readings_of(user: dict, prop_id: str) -> List[dict]:
    items = await db.meter_readings.find(
        {"property_id": prop_id, "user_id": user["id"]}, {"_id": 0, "user_id": 0}
    ).sort("date", -1).to_list(METER_MAX_PER_PROPERTY)
    return _with_usage(items)

@api_router.get("/properties/{prop_id}/readings")
async def list_readings(prop_id: str, user: dict = Depends(get_current_user)):
    await _own_property(user, prop_id)
    return {"readings": await _readings_of(user, prop_id)}

@api_router.post("/properties/{prop_id}/readings")
async def add_reading(prop_id: str, data: MeterReadingIn, user: dict = Depends(get_current_user)):
    await _own_property(user, prop_id)
    try:
        d = date_type.fromisoformat((data.date or "").strip())
    except ValueError:
        raise HTTPException(status_code=400, detail="Nieprawidłowa data odczytu")
    today = _warsaw_now().date()
    if d > today:
        raise HTTPException(status_code=400, detail="Data odczytu nie może być z przyszłości")
    if d < today - timedelta(days=3660 * 2):
        raise HTTPException(status_code=400, detail="Data odczytu jest zbyt odległa (maksymalnie 20 lat wstecz)")
    values = {k: _parse_meter(getattr(data, k), METER_LABELS[k]) for k in METER_KEYS}
    if all(v is None for v in values.values()):
        raise HTTPException(status_code=400, detail="Wpisz stan co najmniej jednego licznika")
    saved_id, replaced = await _save_reading(user["id"], prop_id, d.isoformat(), values, data.note or "")
    return {"ok": True, "id": saved_id, "replaced": replaced}

async def _save_reading(user_id: str, prop_id: str, date_iso: str, values: dict, note: str, source: str = "landlord") -> tuple:
    key = {"property_id": prop_id, "user_id": user_id, "date": date_iso}
    existing = await db.meter_readings.find_one(key, {"_id": 0, "id": 1})
    if not existing and await db.meter_readings.count_documents({"property_id": prop_id, "user_id": user_id}) >= METER_MAX_PER_PROPERTY:
        raise HTTPException(status_code=400, detail="Osiągnięto limit odczytów dla tego lokalu. Usuń najstarsze.")
    now = datetime.now(timezone.utc).isoformat()
    await db.meter_readings.update_one(
        key,
        {"$set": {**values, "note": (note or "").strip()[:300], "source": source, "updated_at": now},
         "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": now}},
        upsert=True,
    )
    saved = await db.meter_readings.find_one(key, {"_id": 0, "id": 1})
    return saved["id"], bool(existing)

@api_router.delete("/properties/{prop_id}/readings/{reading_id}")
async def delete_reading(prop_id: str, reading_id: str, user: dict = Depends(get_current_user)):
    result = await db.meter_readings.delete_one({"id": reading_id, "property_id": prop_id, "user_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Nie znaleziono odczytu")
    return {"ok": True}

@api_router.get("/properties/{prop_id}/folder")
async def property_folder(prop_id: str, user: dict = Depends(get_current_user)):
    """Teczka lokalu: dane lokalu, czynsze, liczniki i przypomnienia w jednym miejscu."""
    prop = await _own_property(user, prop_id)
    today = _warsaw_now().date()
    tr = _tracking_of(prop)
    rent = None
    if tr["enabled"]:
        await _ensure_rent_records(prop, today)
        recs = await db.rent_payments.find(
            {"property_id": prop_id, "user_id": user["id"]}, {"_id": 0}
        ).sort("period", -1).to_list(RENT_MAX_PERIODS + 12)
        year = str(today.year)
        paid_year = sum(
            float(r.get("paid_amount") or r.get("amount") or 0)
            for r in recs if r.get("status") == "paid" and str(r.get("paid_date") or "").startswith(year)
        )
        rent = {
            "tracking": tr,
            "payments": [_public_payment(r) for r in recs[:12]],
            "arrears": _rent_arrears(recs, today),
            "paid_this_year": round(paid_year, 2),
        }
    reminders = await db.reminders.find(
        {"user_id": user["id"], "property_id": prop_id, "done": {"$ne": True}}, {"_id": 0}
    ).sort("due_date", 1).to_list(20)
    readings = await _readings_of(user, prop_id)
    return {
        "today": today.isoformat(),
        "property": {k: v for k, v in prop.items() if k not in ("user_id", "_id", "rent_tracking", "tenant_portal")},
        "portal": _portal_public(prop.get("tenant_portal")),
        "tenant_reports": await _tenant_reports_of(user["id"], prop_id),
        "rent": rent,
        "readings": readings[:24],
        "readings_count": len(readings),
        "reminders": [_public_reminder(r) for r in reminders],
    }

class PropertyReportIn(BaseModel):
    year: int

@api_router.post("/properties/{prop_id}/report")
async def property_report_pdf(prop_id: str, data: PropertyReportIn, user: dict = Depends(get_verified_user)):
    _require_premium(user, "Roczny raport lokalu")
    prop = await _own_property(user, prop_id)
    today = _warsaw_now().date()
    year = data.year
    if not 2000 <= year <= today.year:
        raise HTTPException(status_code=400, detail="Nieprawidłowy rok raportu")
    y = str(year)
    await _ensure_rent_records(prop, today)
    recs = await db.rent_payments.find({"property_id": prop_id, "user_id": user["id"]}, {"_id": 0}).to_list(5000)
    by_period = {r["period"]: r for r in recs if r["period"].startswith(y)}
    months, due_total, paid_for_year = [], 0.0, 0.0
    for i in range(12):
        r = by_period.get(f"{y}-{i + 1:02d}")
        label = PL_MONTHS[i].capitalize()
        if not r:
            months.append({"label": label, "status": None})
            continue
        status = r.get("status")
        if status == "pending" and r["due_date"] >= today.isoformat():
            status = "waiting"
        amount = float(r.get("amount") or 0)
        paid = float(r.get("paid_amount") or amount) if r.get("status") == "paid" else 0.0
        due_total += amount
        paid_for_year += paid
        months.append({"label": label, "status": status, "amount": amount, "paid_amount": paid, "paid_date": r.get("paid_date")})
    year_recs = list(by_period.values())
    unpaid = [r for r in year_recs if r.get("status") == "unpaid"]

    def paid_in_year(rs):
        return sum(float(r.get("paid_amount") or r.get("amount") or 0) for r in rs
                   if r.get("status") == "paid" and str(r.get("paid_date") or "").startswith(y))

    property_revenue = round(paid_in_year(recs), 2)
    account_recs = await db.rent_payments.find(
        {"user_id": user["id"], "status": "paid", "paid_date": {"$gte": f"{y}-01-01", "$lte": f"{y}-12-31"}}, {"_id": 0}
    ).to_list(20000)
    account_revenue = round(paid_in_year(account_recs), 2)
    account_tax = round(min(account_revenue, 100000.0) * 0.085 + max(account_revenue - 100000.0, 0.0) * 0.125, 2)

    readings = [r for r in await _readings_of(user, prop_id) if r["date"].startswith(y)]
    readings.reverse()  # od najstarszego
    usage_totals: Dict[str, float] = {}
    for r in readings:
        for k, v in (r.get("usage") or {}).items():
            usage_totals[k] = round(usage_totals.get(k, 0.0) + v, 4)

    payload = {
        "year": year, "generated_on": today.isoformat(), "property": prop,
        "tracking_used": bool(year_recs), "months": months,
        "due_total": round(due_total, 2), "paid_for_year": round(paid_for_year, 2),
        "arrears": {"count": len(unpaid), "total": round(sum(float(r.get("amount") or 0) for r in unpaid), 2)},
        "readings": readings, "usage_totals": usage_totals,
        "tax": {
            "property_revenue": property_revenue, "account_revenue": account_revenue,
            "over_limit": account_revenue > 100000.0, "account_tax": account_tax,
            "property_tax": round(property_revenue * 0.085, 2),
        },
    }
    return pdf_response(generate_property_report_pdf(payload), f"raport-lokalu-{year}.pdf")

# ---------------- Portal najemcy ----------------
# Wynajmujący tworzy prywatny link dla lokalu. Najemca bez konta zgłasza przez niego wpłatę, stany liczników
# albo usterkę. Zgłoszenia trafiają do teczki lokalu i nic nie zmienia się bez zgody wynajmującego.

TENANT_REPORT_KINDS = ("payment", "reading", "issue")
TENANT_REPORTS_PER_DAY = 20
TENANT_NOTIFY_MINUTES = 30
TENANT_REPORT_STATUSES = ("new", "accepted", "dismissed")
BAD_PORTAL_LINK = "Ten link jest nieprawidłowy albo wynajmujący go wyłączył. Poproś o nowy link."
EXPIRED_PORTAL_LINK = "Ten link wygasł. Jeśli nadal wynajmujesz to mieszkanie, poproś wynajmującego o przedłużenie albo nowy link."
PORTAL_GRACE_DAYS = 30      # po końcu umowy link działa jeszcze miesiąc (kaucja, media)
PORTAL_DEFAULT_DAYS = 365   # bez daty końca umowy link wygasa po roku
PORTAL_MAX_DAYS = 5 * 366
PORTAL_NOTICE_DAYS = 14     # mail do wynajmującego przed wygaśnięciem

def _portal_expires(tp: Optional[dict]):
    """Ostatni dzień działania linku. Starsze linki bez daty wygasają rok od utworzenia."""
    if not tp:
        return None
    try:
        if tp.get("expires_at"):
            return date_type.fromisoformat(tp["expires_at"][:10])
        return date_type.fromisoformat((tp.get("created_at") or "")[:10]) + timedelta(days=PORTAL_DEFAULT_DAYS)
    except ValueError:
        return _warsaw_now().date()

def _portal_dates(lease_end: Optional[str]) -> tuple:
    """Zwraca (koniec_umowy lub None, ostatni dzień działania linku)."""
    today = _warsaw_now().date()
    lease_end = (lease_end or "").strip()
    if not lease_end:
        return None, today + timedelta(days=PORTAL_DEFAULT_DAYS)
    try:
        end = date_type.fromisoformat(lease_end)
    except ValueError:
        raise HTTPException(status_code=400, detail="Podaj datę końca umowy w formacie RRRR-MM-DD")
    if end < today:
        raise HTTPException(status_code=400, detail="Data końca umowy już minęła. Wybierz późniejszą albo zostaw pole puste.")
    if (end - today).days > PORTAL_MAX_DAYS:
        raise HTTPException(status_code=400, detail="Link może działać najwyżej 5 lat. Wybierz wcześniejszą datę.")
    return end, end + timedelta(days=PORTAL_GRACE_DAYS)

def _portal_public(tp: Optional[dict]) -> dict:
    if not tp:
        return {"active": False, "created_at": None, "lease_end": None, "expires_at": None, "expired": False, "days_left": None}
    exp = _portal_expires(tp)
    days_left = (exp - _warsaw_now().date()).days
    return {"active": days_left >= 0, "created_at": tp.get("created_at"), "lease_end": tp.get("lease_end"),
            "expires_at": exp.isoformat(), "expired": days_left < 0, "days_left": days_left}

class TenantLinkIn(BaseModel):
    lease_end: Optional[str] = Field(None, max_length=20)

def _portal_url(token: str) -> str:
    frontend = os.environ.get("FRONTEND_URL", "https://lokumpdf.pl").rstrip("/")
    return f"{frontend}/najemca?t={token}"

async def _portal_by_token(t: str) -> dict:
    t = (t or "").strip()
    if len(t) < 20 or len(t) > 200:
        raise HTTPException(status_code=404, detail=BAD_PORTAL_LINK)
    prop = await db.properties.find_one({"tenant_portal.token_hash": _hash_token(t)}, {"_id": 0})
    if not prop:
        raise HTTPException(status_code=404, detail=BAD_PORTAL_LINK)
    if _portal_expires(prop.get("tenant_portal")) < _warsaw_now().date():
        raise HTTPException(status_code=410, detail=EXPIRED_PORTAL_LINK)
    return prop

def _report_summary(r: dict) -> str:
    d = r.get("data") or {}
    if r.get("kind") == "payment":
        try:
            label = _period_label(d.get("period", ""))
        except HTTPException:
            label = d.get("period", "")
        amount = f" ({_fmt_pln(float(d['amount']))})" if d.get("amount") else ""
        return f"Wpłata czynszu za {label}{amount}"
    if r.get("kind") == "reading":
        try:
            day = date_type.fromisoformat(d.get("date", "")).strftime("%d.%m.%Y")
        except ValueError:
            day = d.get("date", "")
        return f"Stany liczników z {day}"
    text = (d.get("text") or "").strip().replace("\n", " ")
    return "Usterka: " + (text[:80] + ("…" if len(text) > 80 else ""))

def _public_report(r: dict, for_tenant: bool = False) -> dict:
    out = {"id": r["id"], "kind": r["kind"], "status": r["status"], "created_at": r["created_at"],
           "summary": _report_summary(r), "resolved_at": r.get("resolved_at")}
    if not for_tenant:
        out["data"] = r.get("data") or {}
    return out

async def _tenant_reports_of(user_id: str, prop_id: str, limit: int = 30) -> List[dict]:
    items = await db.tenant_reports.find(
        {"property_id": prop_id, "user_id": user_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(200)
    new = [r for r in items if r["status"] == "new"]
    done = [r for r in items if r["status"] != "new"][:limit]
    return [_public_report(r) for r in new + done]

@api_router.post("/properties/{prop_id}/tenant-link")
async def create_tenant_link(prop_id: str, data: Optional[TenantLinkIn] = None, user: dict = Depends(get_verified_user)):
    await _own_property(user, prop_id)
    lease_end, expires = _portal_dates(data.lease_end if data else None)
    token = secrets.token_urlsafe(24)
    now = datetime.now(timezone.utc).isoformat()
    tp = {"token_hash": _hash_token(token), "created_at": now, "expires_at": expires.isoformat(),
          "lease_end": lease_end.isoformat() if lease_end else None}
    await db.properties.update_one({"id": prop_id, "user_id": user["id"]}, {"$set": {"tenant_portal": tp}})
    return {"url": _portal_url(token), **_portal_public(tp)}

@api_router.patch("/properties/{prop_id}/tenant-link")
async def extend_tenant_link(prop_id: str, data: TenantLinkIn, user: dict = Depends(get_current_user)):
    """Zmienia datę końca umowy (i ważność linku) bez zmiany samego linku."""
    prop = await _own_property(user, prop_id)
    if not prop.get("tenant_portal"):
        raise HTTPException(status_code=404, detail="Ten lokal nie ma linku dla najemcy")
    lease_end, expires = _portal_dates(data.lease_end)
    await db.properties.update_one(
        {"id": prop_id, "user_id": user["id"], "tenant_portal": {"$exists": True}},
        {"$set": {"tenant_portal.expires_at": expires.isoformat(),
                  "tenant_portal.lease_end": lease_end.isoformat() if lease_end else None},
         "$unset": {"tenant_portal.expiry_notified": ""}},
    )
    fresh = await db.properties.find_one({"id": prop_id, "user_id": user["id"]}, {"_id": 0, "tenant_portal": 1})
    return _portal_public((fresh or {}).get("tenant_portal"))

@api_router.delete("/properties/{prop_id}/tenant-link")
async def disable_tenant_link(prop_id: str, user: dict = Depends(get_current_user)):
    await _own_property(user, prop_id)
    await db.properties.update_one({"id": prop_id, "user_id": user["id"]}, {"$unset": {"tenant_portal": ""}})
    return {"ok": True}

@api_router.post("/properties/{prop_id}/tenant-reports/{report_id}/{action}")
async def resolve_tenant_report(prop_id: str, report_id: str, action: str, user: dict = Depends(get_current_user)):
    if action not in ("accept", "dismiss"):
        raise HTTPException(status_code=404, detail="Nieznana akcja")
    prop = await _own_property(user, prop_id)
    rep = await db.tenant_reports.find_one({"id": report_id, "property_id": prop_id, "user_id": user["id"]}, {"_id": 0})
    if not rep:
        raise HTTPException(status_code=404, detail="Nie znaleziono zgłoszenia")
    if rep["status"] != "new":
        raise HTTPException(status_code=409, detail="To zgłoszenie zostało już rozpatrzone")
    d = rep.get("data") or {}
    if action == "accept":
        if rep["kind"] == "payment":
            _require_premium(user, "Śledzenie czynszów")
            if not _tracking_of(prop)["enabled"]:
                raise HTTPException(status_code=400, detail="Najpierw włącz śledzenie czynszu dla tego lokalu w zakładce Czynsze.")
            await _mark_payment(user, prop, d["period"], "paid", d.get("paid_date"),
                                str(d["amount"]) if d.get("amount") else None)
        elif rep["kind"] == "reading":
            values = {k: d.get(k) for k in METER_KEYS}
            await _save_reading(user["id"], prop_id, d["date"], values, d.get("note") or "odczyt od najemcy", source="tenant")
    now = datetime.now(timezone.utc).isoformat()
    res = await db.tenant_reports.update_one(
        {"id": report_id, "status": "new"},
        {"$set": {"status": "accepted" if action == "accept" else "dismissed", "resolved_at": now}},
    )
    if res.modified_count == 0:
        raise HTTPException(status_code=409, detail="To zgłoszenie zostało już rozpatrzone")
    return {"ok": True}

class TenantReportIn(BaseModel):
    t: str
    kind: str
    period: Optional[str] = None
    paid_date: Optional[str] = None
    amount: Optional[str] = Field(None, max_length=40)
    date: Optional[str] = None
    elec: Optional[str] = Field("", max_length=40)
    water_cold: Optional[str] = Field("", max_length=40)
    water_hot: Optional[str] = Field("", max_length=40)
    gas: Optional[str] = Field("", max_length=40)
    text: Optional[str] = Field("", max_length=1000)
    website: Optional[str] = ""  # pułapka na boty: prawdziwy formularz zostawia to pole puste

@api_router.get("/tenant/portal")
async def tenant_portal_info(t: str):
    prop = await _portal_by_token(t)
    today = _warsaw_now().date()
    profile = await db.profiles.find_one({"user_id": prop["user_id"]}, {"_id": 0, "name": 1}) or {}
    tr = _tracking_of(prop)
    periods = []
    if tr["enabled"]:
        await _ensure_rent_records(prop, today)
        recs = await db.rent_payments.find(
            {"property_id": prop["id"], "user_id": prop["user_id"]}, {"_id": 0}
        ).sort("period", -1).to_list(4)
        for r in recs:
            status = r.get("status")
            if status == "pending" and r["due_date"] >= today.isoformat():
                status = "waiting"
            periods.append({"period": r["period"], "label": _period_label(r["period"]), "amount": r.get("amount"),
                            "due_date": r["due_date"], "status": status})
    reports = await db.tenant_reports.find({"property_id": prop["id"]}, {"_id": 0}).sort("created_at", -1).to_list(10)
    meters = [k for k in METER_KEYS if (prop.get(f"{k}_num") or "").strip()] or list(METER_KEYS)
    address = prop.get("address", "") + (f", {prop['city']}" if prop.get("city") else "")
    return {
        "today": today.isoformat(), "address": address, "landlord": (profile.get("name") or "").strip(),
        "rent_tracking": bool(tr["enabled"]), "rent_amount": tr.get("amount") or None,
        "periods": periods, "meters": meters,
        "reports": [_public_report(r, for_tenant=True) for r in reports],
    }

def _tenant_report_email(prop: dict, summary: str) -> str:
    frontend = os.environ.get("FRONTEND_URL", "https://lokumpdf.pl").rstrip("/")
    link = f"{frontend}/panel/lokal/{prop['id']}"
    return f"""
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#111;line-height:1.5">
      <h2 style="margin:0 0 14px">Nowe zgłoszenie od najemcy</h2>
      <p style="margin:0 0 6px"><strong>{html_escape(prop.get('address', ''))}</strong></p>
      <p style="margin:0 0 18px">{html_escape(summary)}</p>
      <p style="margin:0 0 22px"><a href="{link}" style="display:inline-block;background:#1a1917;color:#fff;padding:12px 22px;border-radius:4px;text-decoration:none;font-weight:bold">Zobacz w teczce lokalu</a></p>
      <p style="font-size:12px;color:#666;margin:0">Zgłoszenie nic nie zmienia, dopóki go nie potwierdzisz. Kolejne zgłoszenia z tego lokalu w ciągu {TENANT_NOTIFY_MINUTES} minut zobaczysz w teczce bez osobnego maila.</p>
    </div>"""

@api_router.post("/tenant/report")
async def tenant_report(data: TenantReportIn, background_tasks: BackgroundTasks):
    if (data.website or "").strip():
        return {"ok": True}
    prop = await _portal_by_token(data.t)
    now_dt = datetime.now(timezone.utc)
    since = (now_dt - timedelta(hours=24)).isoformat()
    if await db.tenant_reports.count_documents({"property_id": prop["id"], "created_at": {"$gte": since}}) >= TENANT_REPORTS_PER_DAY:
        raise HTTPException(status_code=429, detail="Z tego lokalu wysłano dziś już dużo zgłoszeń. Spróbuj jutro albo skontaktuj się z wynajmującym.")
    today = _warsaw_now().date()
    text = (data.text or "").strip()
    if data.kind == "payment":
        y, m = _period_parts((data.period or "").strip())
        period = f"{y}-{m:02d}"
        lo = (today.replace(day=1) - timedelta(days=730)).strftime("%Y-%m")
        hi = (today.replace(day=28) + timedelta(days=10)).strftime("%Y-%m")
        if not lo <= period <= hi:
            raise HTTPException(status_code=400, detail="Wybierz miesiąc z ostatnich dwóch lat")
        try:
            pd = date_type.fromisoformat(data.paid_date) if data.paid_date else today
        except ValueError:
            raise HTTPException(status_code=400, detail="Nieprawidłowa data wpłaty")
        if pd > today:
            raise HTTPException(status_code=400, detail="Data wpłaty nie może być z przyszłości")
        amount = _check_rent_amount(_parse_amount(data.amount)) if (data.amount or "").strip() else None
        payload = {"period": period, "paid_date": pd.isoformat(), "amount": amount, "note": text[:300]}
    elif data.kind == "reading":
        try:
            d = date_type.fromisoformat((data.date or "").strip()) if data.date else today
        except ValueError:
            raise HTTPException(status_code=400, detail="Nieprawidłowa data odczytu")
        if d > today or d < today - timedelta(days=400):
            raise HTTPException(status_code=400, detail="Data odczytu musi być z ostatniego roku i nie może być z przyszłości")
        values = {k: _parse_meter(getattr(data, k), METER_LABELS[k]) for k in METER_KEYS}
        if all(v is None for v in values.values()):
            raise HTTPException(status_code=400, detail="Wpisz stan co najmniej jednego licznika")
        payload = {"date": d.isoformat(), **values, "note": text[:300]}
    elif data.kind == "issue":
        if len(text) < 3:
            raise HTTPException(status_code=400, detail="Opisz krótko, co się stało")
        payload = {"text": text[:1000]}
    else:
        raise HTTPException(status_code=400, detail="Nieznany rodzaj zgłoszenia")
    doc = {
        "id": str(uuid.uuid4()), "user_id": prop["user_id"], "property_id": prop["id"],
        "kind": data.kind, "status": "new", "data": payload, "created_at": now_dt.isoformat(),
    }
    await db.tenant_reports.insert_one(doc)
    # mail do wynajmującego, najwyżej jeden na lokal co TENANT_NOTIFY_MINUTES minut
    cutoff = (now_dt - timedelta(minutes=TENANT_NOTIFY_MINUTES)).isoformat()
    claimed = await db.properties.update_one(
        {"id": prop["id"], "tenant_portal": {"$exists": True},
         "$or": [{"tenant_portal.last_notified": {"$exists": False}}, {"tenant_portal.last_notified": {"$lt": cutoff}}]},
        {"$set": {"tenant_portal.last_notified": now_dt.isoformat()}},
    )
    if claimed.modified_count:
        owner = await db.users.find_one({"id": prop["user_id"]}, {"_id": 0, "email": 1, "email_verified": 1})
        if owner and owner.get("email_verified") is not False:
            summary = _report_summary(doc)
            background_tasks.add_task(
                _send_email_sync, owner["email"], f"Najemca: {summary[:70]} - LOKUM.PDF", _tenant_report_email(prop, summary)
            )
    return {"ok": True, "summary": _report_summary(doc)}

# ---------------- Landlord profile ----------------

class ProfileIn(BaseModel):
    name: Optional[str] = ""
    id_number: Optional[str] = ""
    city: Optional[str] = ""
    address: Optional[str] = ""
    bank_account: Optional[str] = ""

@api_router.get("/profile")
async def get_profile(user: dict = Depends(get_current_user)):
    doc = await db.profiles.find_one({"user_id": user["id"]}, {"_id": 0, "user_id": 0}) or {}
    return {
        "name": doc.get("name", ""),
        "id_number": doc.get("id_number", ""),
        "city": doc.get("city", ""),
        "address": doc.get("address", ""),
        "bank_account": doc.get("bank_account", ""),
    }

@api_router.put("/profile")
async def save_profile(data: ProfileIn, user: dict = Depends(get_current_user)):
    fields = {
        "name": (data.name or "").strip()[:200],
        "id_number": (data.id_number or "").strip()[:100],
        "city": (data.city or "").strip()[:100],
        "address": (data.address or "").strip()[:200],
        "bank_account": (data.bank_account or "").strip()[:60],
    }
    await db.profiles.update_one({"user_id": user["id"]}, {"$set": fields}, upsert=True)
    return fields

# ---------------- Konto: eksport i usunięcie danych ----------------

class DeleteAccountIn(BaseModel):
    password: str

async def _build_account_export(user: dict) -> dict:
    profile = await db.profiles.find_one({"user_id": user["id"]}, {"_id": 0, "user_id": 0}) or {}
    props = await db.properties.find({"user_id": user["id"]}, {"_id": 0, "user_id": 0, "tenant_portal": 0}).sort("created_at", -1).to_list(1000)
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "account": {k: user.get(k) for k in ("id", "name", "email", "created_at", "plan", "email_verified", "heard_from", "heard_from_other")},
        "profile": profile,
        "properties": props,
        "reminders": await db.reminders.find({"user_id": user["id"]}, {"_id": 0, "user_id": 0, "lock_until": 0}).to_list(1000),
        "rent_payments": await db.rent_payments.find({"user_id": user["id"]}, {"_id": 0, "user_id": 0, "token_hash": 0, "token_hashes": 0, "token_exp": 0, "lock_until": 0}).to_list(5000),
        "meter_readings": await db.meter_readings.find({"user_id": user["id"]}, {"_id": 0, "user_id": 0}).sort("date", 1).to_list(20000),
        "tenant_reports": await db.tenant_reports.find({"user_id": user["id"]}, {"_id": 0, "user_id": 0}).sort("created_at", 1).to_list(20000),
    }

@api_router.get("/account/export-pdf")
async def export_account_pdf(user: dict = Depends(get_current_user)):
    payload = await _build_account_export(user)
    return pdf_response(generate_account_export_pdf(payload), "lokum-moje-dane.pdf")

@api_router.get("/account/export")
async def export_account(user: dict = Depends(get_current_user)):
    payload = await _build_account_export(user)
    return JSONResponse(
        content=payload,
        headers={"Content-Disposition": 'attachment; filename="lokum-moje-dane.json"'},
    )

@api_router.post("/account/delete")
async def delete_account(data: DeleteAccountIn, response: Response, user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]})
    if not full or not verify_password(data.password, full["password_hash"]):
        raise HTTPException(status_code=401, detail="Nieprawidłowe hasło")
    uid, email = user["id"], user["email"]
    await db.properties.delete_many({"user_id": uid})
    await db.profiles.delete_many({"user_id": uid})
    await db.reminders.delete_many({"user_id": uid})
    await db.rent_payments.delete_many({"user_id": uid})
    await db.meter_readings.delete_many({"user_id": uid})
    await db.tenant_reports.delete_many({"user_id": uid})
    await db.password_resets.delete_many({"user_id": uid})
    await db.email_verifications.delete_many({"user_id": uid})
    await db.leads.delete_many({"email": email})
    await db.login_attempts.delete_many({"identifier": {"$regex": ":" + re.escape(email) + "$"}})
    await db.users.delete_one({"id": uid})
    response.delete_cookie("access_token", path="/", secure=True, samesite="none")
    response.delete_cookie("refresh_token", path="/", secure=True, samesite="none")
    return {"ok": True}

# ---------------- PDF generators ----------------

def pdf_response(pdf_bytes: bytes, filename: str) -> RawResponse:
    return RawResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

class LeaseIn(BaseModel):
    occasional: bool = False
    city: str = ""
    date: str = ""
    address: str = ""
    area: str = ""
    kw: str = ""
    furniture: str = ""
    appliances: str = ""
    landlord_name: str = ""
    landlord_id: str = ""
    landlord_address: str = ""
    tenant_name: str = ""
    tenant_id: str = ""
    tenant_address: str = ""
    rent_amount: str = ""
    deposit_amount: str = ""
    payment_day: str = ""
    start_date: str = ""
    end_date: str = ""
    alt_address: str = ""
    alt_owner: str = ""
    smoking_penalty: str = "1000"
    bank_account: str = ""
    persons_count: str = ""
    media_mode: str = "direct"
    media_advance: str = ""
    admin_mode: str = "landlord"
    notice_months: str = "1"
    clauses: dict = Field(default_factory=dict)
    custom_texts: Optional[dict] = Field(default_factory=dict)
    landlord_signature: Optional[str] = None
    tenant_signature: Optional[str] = None

@api_router.post("/documents/lease")
async def lease_pdf(data: LeaseIn, user: dict = Depends(get_verified_user)):
    pdf = generate_lease_pdf(data.model_dump())
    return pdf_response(pdf, "umowa-najmu.pdf")

class DeductionIn(BaseModel):
    label: str = ""
    amount: str = ""

class DepositSettlementIn(BaseModel):
    city: str = ""
    date: str = ""
    address: str = ""
    lease_date: str = ""
    landlord_name: str = ""
    tenant_name: str = ""
    deposit_paid: str = ""
    rent_start: str = ""
    rent_now: str = ""
    valorize: bool = True
    vacated_date: str = ""
    protocol_date: str = ""
    refund_account: str = ""
    notes: str = ""
    deductions: List[DeductionIn] = Field(default_factory=list)
    landlord_signature: Optional[str] = None
    tenant_signature: Optional[str] = None

@api_router.post("/documents/deposit-settlement")
async def deposit_settlement_pdf(data: DepositSettlementIn, user: dict = Depends(get_verified_user)):
    payload = {}
    for k, v in data.model_dump().items():
        if isinstance(v, str):
            v = v[:600_000 if k.endswith("_signature") else 2000]
        payload[k] = v
    payload["deductions"] = payload["deductions"][:30]
    return pdf_response(generate_deposit_settlement_pdf(payload), "rozliczenie-kaucji.pdf")

LETTER_KINDS = {
    "aneks": (generate_annex_pdf, "aneks-do-umowy.pdf"),
    "wezwanie": (generate_payment_demand_pdf, "wezwanie-do-zaplaty.pdf"),
    "wypowiedzenie": (generate_termination_pdf, "wypowiedzenie-umowy-najmu.pdf"),
    "podwyzka": (generate_rent_increase_pdf, "wypowiedzenie-wysokosci-czynszu.pdf"),
}

class LetterIn(BaseModel):
    kind: str
    city: str = ""
    date: str = ""
    address: str = ""
    lease_date: str = ""
    landlord_name: str = ""
    landlord_address: str = ""
    tenant_name: str = ""
    tenant_address: str = ""
    # aneks
    annex_no: str = "1"
    new_rent: str = ""
    rent_from: str = ""
    new_end_date: str = ""
    other_changes: str = ""
    occasional: bool = False
    # wezwanie
    amount: str = ""
    title: str = ""
    due_days: str = "7"
    bank_account: str = ""
    interest: bool = True
    warn_termination: bool = False
    # wypowiedzenie
    from_party: str = "landlord"
    reason: str = "arrears"
    reason_text: str = ""
    warning_date: str = ""
    arrears_info: str = ""
    end_date: str = ""
    extra: str = ""
    # podwyżka czynszu
    old_rent: str = ""
    raise_reason: str = ""
    # podpisy narysowane na ekranie (opcjonalne, data URL)
    landlord_signature: Optional[str] = None
    tenant_signature: Optional[str] = None

@api_router.post("/documents/letter")
async def letter_pdf(data: LetterIn, user: dict = Depends(get_verified_user)):
    _require_premium(user, "Pisma")
    if data.kind not in LETTER_KINDS:
        raise HTTPException(status_code=422, detail="Nieznany rodzaj pisma")
    if data.kind == "podwyzka" and data.occasional:
        raise HTTPException(
            status_code=422,
            detail="W najmie okazjonalnym przepisy o wypowiedzeniu wysokości czynszu (art. 8a) się nie stosują. Zmianę czynszu ustal aneksem podpisanym przez obie strony.",
        )
    generator, filename = LETTER_KINDS[data.kind]
    payload = {}
    for k, v in data.model_dump().items():
        if isinstance(v, str):
            limit = 600_000 if k.endswith("_signature") else 2000
            v = v[:limit]
        payload[k] = v
    pdf = generator(payload)
    return pdf_response(pdf, filename)

class NotaryPackIn(BaseModel):
    city: str = ""
    date: str = ""
    address: str = ""
    lease_date: str = ""
    start_date: str = ""
    end_date: str = ""
    landlord_name: str = ""
    tenant_name: str = ""
    tenant_id: str = ""
    tenant_address: str = ""
    persons: str = ""
    alt_address: str = ""
    alt_owner_name: str = ""
    alt_owner_id: str = ""
    alt_owner_address: str = ""
    alt_owner_title: str = ""

def _cap_strings(d: dict, limit: int = 2000) -> dict:
    return {k: (v[:limit] if isinstance(v, str) else v) for k, v in d.items()}

@api_router.post("/documents/notary-pack")
async def notary_pack_pdf(data: NotaryPackIn, user: dict = Depends(get_verified_user)):
    _require_premium(user, "Pakiet dla notariusza")
    pdf = generate_notary_pack_pdf(_cap_strings(data.model_dump()))
    return pdf_response(pdf, "najem-okazjonalny-pakiet-notarialny.pdf")

class VacateDemandIn(BaseModel):
    city: str = ""
    date: str = ""
    address: str = ""
    lease_date: str = ""
    end_date: str = ""
    basis: str = "expired"
    days: str = "7"
    landlord_name: str = ""
    landlord_address: str = ""
    tenant_name: str = ""
    tenant_address: str = ""

@api_router.post("/documents/vacate-demand")
async def vacate_demand_pdf(data: VacateDemandIn, user: dict = Depends(get_verified_user)):
    _require_premium(user, "Pisma")
    pdf = generate_vacate_demand_pdf(_cap_strings(data.model_dump()))
    return pdf_response(pdf, "zadanie-oproznienia-lokalu.pdf")

class DepositIn(BaseModel):
    city: str = ""
    date: str = ""
    address: str = ""
    landlord_name: str = ""
    tenant_name: str = ""
    amount: str = ""
    method: str = "Przelew bankowy"
    signature: Optional[str] = None

@api_router.post("/documents/deposit")
async def deposit_pdf(data: DepositIn, user: dict = Depends(get_verified_user)):
    pdf = generate_deposit_pdf(data.model_dump())
    return pdf_response(pdf, "potwierdzenie-kaucji.pdf")

class ProtocolIn(BaseModel):
    city: str = ""
    date: str = ""
    contract_ref: str = ""
    address: str = ""
    area: str = ""
    rooms: str = ""
    landlord_name: str = ""
    landlord_id: str = ""
    tenant_name: str = ""
    tenant_id: str = ""
    elec_num: str = ""
    elec_val: str = ""
    water_cold_num: str = ""
    water_cold_val: str = ""
    water_hot_num: str = ""
    water_hot_val: str = ""
    gas_num: str = ""
    gas_val: str = ""
    heating_val: str = ""
    walls: str = ""
    floors: str = ""
    doors_windows: str = ""
    installations: str = ""
    defects: str = ""
    furniture: str = ""
    appliances: str = ""
    keys_count: str = ""
    remotes_count: str = ""
    access_codes: str = ""
    photos: List[str] = Field(default_factory=list)
    landlord_signature: Optional[str] = None
    tenant_signature: Optional[str] = None

@api_router.post("/documents/protocol")
async def protocol_pdf(data: ProtocolIn, user: dict = Depends(get_verified_user)):
    pdf = generate_protocol_pdf(data.model_dump())
    return pdf_response(pdf, "protokol-zdawczo-odbiorczy.pdf")

class UtilitiesIn(BaseModel):
    city: str = ""
    date: str = ""
    address: str = ""
    tenant_name: str = ""
    elec_start: str = ""
    elec_end: str = ""
    elec_rate: str = "1.20"
    water_start: str = ""
    water_end: str = ""
    water_rate: str = "15.50"
    gas_start: str = ""
    gas_end: str = ""
    gas_rate: str = "3.50"
    landlord_signature: Optional[str] = None  
    tenant_signature: Optional[str] = None   

@api_router.post("/documents/utilities")
async def utilities_pdf(data: UtilitiesIn, user: dict = Depends(get_verified_user)):
    pdf = generate_utilities_pdf(data.model_dump())
    return pdf_response(pdf, "rozliczenie-mediow.pdf")

# ---------------- Forgot / Reset Password ----------------

RESET_TOKEN_TTL_MINUTES = 60


def _hash_token(token: str) -> str:
    # W bazie trzymamy tylko skrót tokenu, nigdy sam token
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _send_email_sync(to: str, subject: str, html: str) -> bool:
    """Wysyła e-mail przez API Resend (HTTPS, działa na Railway). Zwraca False, gdy wysyłka się nie udała."""
    log = logging.getLogger(__name__)
    api_key = os.environ.get("RESEND_API_KEY")
    sender = os.environ.get("MAIL_FROM", "LOKUM.PDF <onboarding@resend.dev>")
    if not api_key:
        log.warning("Brak RESEND_API_KEY - e-mail do %s NIE został wysłany.", to)
        return False
    payload = json.dumps({"from": sender, "to": [to], "subject": subject, "html": html}).encode("utf-8")
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "lokum-pdf/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            log.info("Wysłano e-mail (status %s).", resp.status)
        return True
    except Exception as exc:
        detail = getattr(exc, "read", lambda: b"")().decode("utf-8", "ignore")
        log.error("Błąd wysyłki e-maila: %s %s", exc, detail)
        return False


EMAIL_VERIFY_TTL_HOURS = 48

def _verification_link(token: str) -> str:
    frontend = os.environ.get("FRONTEND_URL", "https://lokumpdf.pl").rstrip("/")
    return f"{frontend}/potwierdz-email?token={token}"

async def _create_verification_token(user_id: str, email: str) -> str:
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    await db.email_verifications.delete_many({"user_id": user_id})
    await db.email_verifications.insert_one({
        "token_hash": _hash_token(token),
        "user_id": user_id,
        "email": email,
        "created_at": now,
        "expires_at": now + timedelta(hours=EMAIL_VERIFY_TTL_HOURS),
    })
    return token

def _verification_email_html(name: str, link: str, welcome: bool = False) -> str:
    frontend = os.environ.get("FRONTEND_URL", "https://lokumpdf.pl").rstrip("/")
    greeting = f"Cześć {html_escape(name.strip())}," if name and name.strip() else "Cześć,"
    intro = (
        "dziękujemy za założenie konta w LOKUM.PDF. Serwis jest we wczesnej fazie testów i na razie można z niego korzystać bezpłatnie."
        if welcome else
        "prosimy o potwierdzenie adresu e-mail przypisanego do konta w LOKUM.PDF."
    )
    steps = """
      <p><strong>Jak zacząć po potwierdzeniu:</strong></p>
      <ol>
        <li>W zakładce <em>Moje lokale</em> zapisz swoje dane i lokale. Wystarczy raz.</li>
        <li>W umowie, protokole, kaucji i rozliczeniu mediów wybierz lokal z listy, a dane uzupełnią się same.</li>
        <li>Pobierz gotowy dokument w PDF.</li>
      </ol>
    """ if welcome else ""
    return f"""
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;line-height:1.55">
      <h2 style="margin:0 0 16px">Potwierdź adres e-mail</h2>
      <p>{greeting}</p>
      <p>{intro}</p>
      <p>Kliknij przycisk, aby potwierdzić, że ten adres należy do Ciebie. Bez potwierdzenia nie można generować dokumentów.</p>
      <p><a href="{link}" style="display:inline-block;background:#b5381f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:4px">Potwierdź adres e-mail</a></p>
      <p style="font-size:13px;color:#555">Link jest ważny przez {EMAIL_VERIFY_TTL_HOURS} godziny. Jeśli to nie Ty zakładałeś konto, zignoruj tę wiadomość.</p>
      {steps}
      <p>Narzędzie dopiero powstaje, więc będziemy wdzięczni za każdą uwagę. Wystarczy odpowiedzieć na tę wiadomość albo napisać na kontakt@lokumpdf.pl.</p>
      <p style="font-size:12px;color:#777;margin-top:24px">Dokumenty generowane w serwisie mają charakter pomocniczy i nie stanowią porady prawnej. Szczegóły: <a href="{frontend}/regulamin">Regulamin</a> i <a href="{frontend}/polityka-prywatnosci">Polityka prywatności</a>.</p>
    </div>
    """


class VerifyEmailRequest(BaseModel):
    token: str


@api_router.post("/auth/verify-email")
async def verify_email(data: VerifyEmailRequest):
    invalid = HTTPException(status_code=400, detail="Link jest nieprawidłowy lub wygasł. Zaloguj się i poproś o nowy.")
    record = await db.email_verifications.find_one({"token_hash": _hash_token(data.token)})
    if not record:
        raise invalid
    expires_at = record["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        await db.email_verifications.delete_one({"_id": record["_id"]})
        raise invalid
    user = await db.users.find_one({"id": record["user_id"]})
    if not user or user.get("email") != record.get("email"):
        raise invalid
    await db.users.update_one({"id": user["id"]}, {"$set": {"email_verified": True}})
    await db.email_verifications.delete_many({"user_id": user["id"]})
    return {"ok": True, "message": "Adres e-mail został potwierdzony."}


@api_router.post("/auth/resend-verification")
async def resend_verification(background_tasks: BackgroundTasks, user: dict = Depends(get_current_user)):
    if user.get("email_verified") is not False:
        return {"ok": True, "message": "Adres e-mail jest już potwierdzony."}
    recent = await db.email_verifications.find_one(
        {"user_id": user["id"], "created_at": {"$gt": datetime.now(timezone.utc) - timedelta(minutes=1)}}
    )
    if recent:
        raise HTTPException(status_code=429, detail="Link został wysłany przed chwilą. Poczekaj minutę i spróbuj ponownie.")
    token = await _create_verification_token(user["id"], user["email"])
    background_tasks.add_task(
        _send_email_sync, user["email"], "Potwierdź adres e-mail - LOKUM.PDF",
        _verification_email_html(user.get("name", ""), _verification_link(token)),
    )
    return {"ok": True, "message": "Wysłaliśmy nowy link potwierdzający."}


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    password: str


GENERIC_FORGOT_MESSAGE = "Jeśli podany e-mail istnieje w bazie, wysłano instrukcję resetowania."


@api_router.post("/forgot-password")
async def forgot_password(data: ForgotPasswordRequest, background_tasks: BackgroundTasks):
    email = data.email.strip().lower()
    user = await db.users.find_one({"email": email})
    if user:
        now = datetime.now(timezone.utc)
        # ochrona przed spamem: max 1 mail na minutę dla jednego konta
        recent = await db.password_resets.find_one(
            {"user_id": user["id"], "created_at": {"$gt": now - timedelta(minutes=1)}}
        )
        if not recent:
            token = secrets.token_urlsafe(32)
            await db.password_resets.delete_many({"user_id": user["id"]})
            await db.password_resets.insert_one({
                "token_hash": _hash_token(token),
                "user_id": user["id"],
                "created_at": now,
                "expires_at": now + timedelta(minutes=RESET_TOKEN_TTL_MINUTES),
            })
            frontend = os.environ.get("FRONTEND_URL", "https://lokumpdf.pl").rstrip("/")
            link = f"{frontend}/reset-password?token={token}"
            html = (
                "<p>Cześć,</p>"
                "<p>Otrzymaliśmy prośbę o zresetowanie hasła do konta w LOKUM.PDF.</p>"
                f'<p><a href="{link}">Ustaw nowe hasło</a></p>'
                f"<p>Link jest ważny przez {RESET_TOKEN_TTL_MINUTES} minut. "
                "Jeśli to nie Ty, zignoruj tę wiadomość - Twoje hasło pozostanie bez zmian.</p>"
            )
            background_tasks.add_task(_send_email_sync, email, "Resetowanie hasła - LOKUM.PDF", html)
    # zawsze ta sama odpowiedź, żeby nie ujawniać, które e-maile istnieją
    return {"status": "success", "message": GENERIC_FORGOT_MESSAGE}


@api_router.post("/reset-password")
async def reset_password(data: ResetPasswordRequest):
    validate_password_or_raise(data.password)
    record = await db.password_resets.find_one({"token_hash": _hash_token(data.token)})
    invalid = HTTPException(status_code=400, detail="Link jest nieprawidłowy lub wygasł. Poproś o nowy.")
    if not record:
        raise invalid
    expires_at = record["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        await db.password_resets.delete_one({"_id": record["_id"]})
        raise invalid
    await db.users.update_one(
        {"id": record["user_id"]},
        {"$set": {"password_hash": hash_password(data.password), "email_verified": True,
                  "password_changed_at": int(datetime.now(timezone.utc).timestamp())}},
    )
    # token jest jednorazowy; czyścimy też blokady logowania
    await db.password_resets.delete_many({"user_id": record["user_id"]})
    return {"ok": True, "message": "Hasło zostało zmienione. Możesz się zalogować."}

@app.get("/")
async def root():
    return {"message": "LOKUM.PDF API"}


# ---------------- Przypomnienia e-mail ----------------

from datetime import date as date_type

try:
    from zoneinfo import ZoneInfo
    WARSAW = ZoneInfo("Europe/Warsaw")
except Exception:  # brak bazy stref czasowych w systemie
    WARSAW = timezone(timedelta(hours=1))

REMINDER_SEND_HOUR = 8      # maile wychodzą od 8:00 czasu polskiego
MAX_REMINDERS_PER_USER = 100

REMINDER_KINDS = {
    "koniec_umowy": {
        "label": "Koniec umowy najmu",
        "offsets": [60, 30, 7],
        "hint": "Zbliża się koniec umowy najmu. Warto z wyprzedzeniem ustalić z najemcą, czy najem jest kontynuowany "
                "(w zakładce Pisma przygotujesz aneks) albo umówić termin wydania lokalu i protokołu zdawczo-odbiorczego.",
    },
    "us_zgloszenie": {
        "label": "Zgłoszenie najmu okazjonalnego do urzędu skarbowego",
        "offsets": [7, 3, 1],
        "hint": "Przy najmie okazjonalnym wynajmujący zgłasza zawarcie umowy naczelnikowi urzędu skarbowego w ciągu 14 dni od rozpoczęcia najmu. "
                "Sprawdź w urzędzie lub u doradcy, jak dopełnić tego w Twoim przypadku.",
    },
    "zwrot_kaucji": {
        "label": "Termin zwrotu kaucji",
        "offsets": [7, 2, 0],
        "hint": "Kaucję należy rozliczyć i zwrócić w ciągu miesiąca od opróżnienia lokalu. "
                "W zakładce Rozliczenie kaucji przygotujesz rozliczenie (z waloryzacją) w PDF.",
    },
    "wlasne": {
        "label": "Własne przypomnienie",
        "offsets": [7, 1],
        "hint": "",
    },
}

class ReminderIn(BaseModel):
    kind: str = "wlasne"
    title: str = ""
    due_date: str
    property_id: Optional[str] = None
    note: str = ""
    offsets: Optional[List[int]] = None

class ReminderUpdateIn(BaseModel):
    title: Optional[str] = None
    due_date: Optional[str] = None
    note: Optional[str] = None
    done: Optional[bool] = None
    offsets: Optional[List[int]] = None

def _warsaw_now() -> datetime:
    return datetime.now(WARSAW)

def _parse_due(value: str, *, not_before: Optional[date_type] = None) -> date_type:
    try:
        d = date_type.fromisoformat((value or "").strip())
    except ValueError:
        raise HTTPException(status_code=400, detail="Nieprawidłowa data terminu")
    today = _warsaw_now().date()
    if not_before and d < not_before:
        raise HTTPException(status_code=400, detail="Termin nie może być w przeszłości")
    if d > today + timedelta(days=3650):
        raise HTTPException(status_code=400, detail="Termin jest zbyt odległy (maksymalnie 10 lat)")
    return d

def _clean_offsets(offsets: Optional[List[int]], kind: str) -> List[int]:
    if offsets is None:
        return list(REMINDER_KINDS[kind]["offsets"])
    cleaned = sorted({int(o) for o in offsets if isinstance(o, int) and 0 <= o <= 365}, reverse=True)[:5]
    if not cleaned:
        raise HTTPException(status_code=400, detail="Wybierz co najmniej jedno wcześniejsze powiadomienie")
    return cleaned

def _already_past_offsets(offsets: List[int], due: date_type) -> List[int]:
    """Powiadomienia, których termin już minął w chwili tworzenia przypomnienia - nie wysyłamy ich wstecz."""
    days_left = (due - _warsaw_now().date()).days
    return [o for o in offsets if o > days_left]

def _public_reminder(r: dict) -> dict:
    return {k: v for k, v in r.items() if k not in ("_id", "user_id", "lock_until")}

@api_router.get("/reminders")
async def list_reminders(user: dict = Depends(get_current_user)):
    items = await db.reminders.find({"user_id": user["id"]}, {"_id": 0}).sort("due_date", 1).to_list(500)
    return [_public_reminder(r) for r in items]

@api_router.post("/reminders")
async def create_reminder(data: ReminderIn, user: dict = Depends(get_verified_user)):
    if data.kind not in REMINDER_KINDS:
        raise HTTPException(status_code=400, detail="Nieznany rodzaj przypomnienia")
    if await db.reminders.count_documents({"user_id": user["id"]}) >= MAX_REMINDERS_PER_USER:
        raise HTTPException(status_code=400, detail="Osiągnięto limit przypomnień. Usuń nieaktualne.")
    await _check_reminder_limit(user)
    due = _parse_due(data.due_date, not_before=_warsaw_now().date())
    offsets = _clean_offsets(data.offsets, data.kind)
    title = (data.title or "").strip()[:120] or REMINDER_KINDS[data.kind]["label"]
    label = ""
    if data.property_id:
        prop = await db.properties.find_one({"id": data.property_id, "user_id": user["id"]}, {"_id": 0})
        if not prop:
            raise HTTPException(status_code=404, detail="Nie znaleziono lokalu")
        label = (prop.get("address") or "")[:200]
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "kind": data.kind,
        "title": title,
        "due_date": due.isoformat(),
        "property_id": data.property_id or None,
        "property_label": label,
        "note": (data.note or "").strip()[:500],
        "offsets": offsets,
        "sent": _already_past_offsets(offsets, due),
        "done": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.reminders.insert_one(dict(doc))
    return _public_reminder(doc)

@api_router.put("/reminders/{reminder_id}")
async def update_reminder(reminder_id: str, data: ReminderUpdateIn, user: dict = Depends(get_current_user)):
    cur = await db.reminders.find_one({"id": reminder_id, "user_id": user["id"]}, {"_id": 0})
    if not cur:
        raise HTTPException(status_code=404, detail="Nie znaleziono przypomnienia")
    upd: dict = {}
    if data.title is not None:
        upd["title"] = data.title.strip()[:120] or REMINDER_KINDS.get(cur["kind"], REMINDER_KINDS["wlasne"])["label"]
    if data.note is not None:
        upd["note"] = data.note.strip()[:500]
    if data.done is not None:
        if cur.get("done") and not data.done:
            await _check_reminder_limit(user)
        upd["done"] = bool(data.done)
    if data.due_date is not None or data.offsets is not None:
        due = _parse_due(data.due_date, not_before=_warsaw_now().date()) if data.due_date is not None else date_type.fromisoformat(cur["due_date"])
        offsets = _clean_offsets(data.offsets, cur["kind"]) if data.offsets is not None else cur.get("offsets", [])
        upd.update({"due_date": due.isoformat(), "offsets": offsets, "sent": _already_past_offsets(offsets, due)})
    if upd:
        await db.reminders.update_one({"id": reminder_id, "user_id": user["id"]}, {"$set": upd})
    fresh = await db.reminders.find_one({"id": reminder_id, "user_id": user["id"]}, {"_id": 0})
    return _public_reminder(fresh)

@api_router.delete("/reminders/{reminder_id}")
async def delete_reminder(reminder_id: str, user: dict = Depends(get_current_user)):
    res = await db.reminders.delete_one({"id": reminder_id, "user_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Nie znaleziono przypomnienia")
    return {"ok": True}

def _plural_days(n: int) -> str:
    return "1 dzień" if n == 1 else f"{n} dni"

def _reminder_email(r: dict, days_left: int) -> tuple:
    frontend = os.environ.get("FRONTEND_URL", "https://lokumpdf.pl").rstrip("/")
    due = date_type.fromisoformat(r["due_date"])
    due_pl = due.strftime("%d.%m.%Y")
    if days_left < 0:
        when, when_sub = "termin minął", f"termin minął {_plural_days(-days_left)} temu"
    elif days_left == 0:
        when, when_sub = "dziś", "termin przypada dzisiaj"
    elif days_left == 1:
        when, when_sub = "jutro", "termin przypada jutro"
    else:
        when, when_sub = f"za {_plural_days(days_left)}", f"do terminu zostało {_plural_days(days_left)}"
    subject = f"Przypomnienie: {r['title']} ({when}, {due_pl})"
    hint = REMINDER_KINDS.get(r.get("kind"), REMINDER_KINDS["wlasne"])["hint"]
    rows = f"<p style='margin:0 0 6px'><strong>{html_escape(r['title'])}</strong></p>"
    rows += f"<p style='margin:0 0 6px'>Termin: <strong>{due_pl}</strong> ({when_sub})</p>"
    if r.get("property_label"):
        rows += f"<p style='margin:0 0 6px'>Lokal: {html_escape(r['property_label'])}</p>"
    if r.get("note"):
        rows += f"<p style='margin:0 0 6px'>Notatka: {html_escape(r['note'])}</p>"
    if hint:
        rows += f"<p style='margin:12px 0 0;color:#444'>{html_escape(hint)}</p>"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#111;line-height:1.5">
      <h2 style="margin:0 0 16px">Przypomnienie z LOKUM.PDF</h2>
      {rows}
      <p style="margin:20px 0"><a href="{frontend}/panel/przypomnienia" style="background:#c2410c;color:#fff;padding:10px 18px;border-radius:4px;text-decoration:none">Otwórz panel</a></p>
      <p style="font-size:12px;color:#777">Dostajesz tę wiadomość, bo sam(a) ustawiłeś(aś) to przypomnienie w LOKUM.PDF. Możesz je oznaczyć jako zrobione lub usunąć w panelu, wtedy kolejne maile nie wyjdą.
      Przypomnienie jest pomocą organizacyjną, nie porada prawną.</p>
    </div>"""
    return subject, html

async def process_reminders(now: Optional[datetime] = None) -> int:
    """Wysyła zaległe przypomnienia. Zwraca liczbę wysłanych maili. Jeden mail na przypomnienie na przebieg."""
    log = logging.getLogger(__name__)
    now = now or _warsaw_now()
    if now.hour < REMINDER_SEND_HOUR:
        return 0
    today = now.date()
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    sent_count = 0
    async for r in db.reminders.find({"done": {"$ne": True}}, {"_id": 0}):
        try:
            due = date_type.fromisoformat(r["due_date"])
            days_left = (due - today).days
            sent = set(r.get("sent", []))
            pending = [o for o in r.get("offsets", []) if days_left <= o and o not in sent]
            if not pending:
                continue
            if days_left < -3:
                # Po terminie nie wysyłamy już nic, tylko zamykamy przypomnienie
                await db.reminders.update_one({"id": r["id"]}, {"$addToSet": {"sent": {"$each": pending}}})
                continue
            claimed = await db.reminders.find_one_and_update(
                {"id": r["id"], "$or": [{"lock_until": {"$exists": False}}, {"lock_until": None}, {"lock_until": {"$lt": now_utc}}]},
                {"$set": {"lock_until": now_utc + timedelta(minutes=10)}},
            )
            if not claimed:
                continue
            user = await db.users.find_one({"id": r["user_id"]}, {"_id": 0, "email": 1, "email_verified": 1})
            if not user or user.get("email_verified") is False:
                await db.reminders.update_one({"id": r["id"]}, {"$unset": {"lock_until": ""}})
                continue
            subject, html = _reminder_email(r, days_left)
            ok = await asyncio.to_thread(_send_email_sync, user["email"], subject, html)
            if ok is False:
                continue  # blokada wygaśnie po 10 minutach i wtedy spróbujemy ponownie
            await db.reminders.update_one(
                {"id": r["id"]},
                {"$addToSet": {"sent": {"$each": pending}}, "$set": {"last_sent_at": datetime.now(timezone.utc).isoformat()}, "$unset": {"lock_until": ""}},
            )
            sent_count += 1
        except Exception as exc:
            log.error("process_reminders(%s): %s", r.get("id"), exc)
    return sent_count

def _portal_expiry_email(prop: dict, exp) -> tuple:
    frontend = os.environ.get("FRONTEND_URL", "https://lokumpdf.pl").rstrip("/")
    link = f"{frontend}/panel/lokal/{prop['id']}"
    address = html_escape(prop.get("address", ""))
    day = exp.strftime("%d.%m.%Y")
    subject = f"Link dla najemcy wygasa {day} ({prop.get('address', '')})"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#111;line-height:1.5">
      <h2 style="margin:0 0 14px">Link dla najemcy wkrótce wygaśnie</h2>
      <p style="margin:0 0 6px"><strong>{address}</strong></p>
      <p style="margin:0 0 18px">Link przestanie działać po <strong>{day}</strong>. Jeśli najemca dalej mieszka w lokalu, przedłuż go w teczce lokalu. Jeśli się wyprowadza, nic nie musisz robić.</p>
      <p style="margin:0 0 22px"><a href="{link}" style="display:inline-block;background:#1a1917;color:#fff;padding:12px 22px;border-radius:4px;text-decoration:none;font-weight:bold">Otwórz teczkę lokalu</a></p>
      <p style="font-size:12px;color:#666;margin:0">Dostajesz tę wiadomość, bo utworzyłeś(aś) w LOKUM.PDF link dla najemcy.</p>
    </div>"""
    return subject, html

async def process_portal_expiry(now: Optional[datetime] = None) -> int:
    """Jeden mail na link, PORTAL_NOTICE_DAYS dni przed wygaśnięciem."""
    log = logging.getLogger(__name__)
    now = now or _warsaw_now()
    if now.hour < REMINDER_SEND_HOUR:
        return 0
    today = now.date()
    sent = 0
    async for prop in db.properties.find(
        {"tenant_portal": {"$exists": True}, "tenant_portal.expiry_notified": {"$exists": False}},
        {"_id": 0, "id": 1, "user_id": 1, "address": 1, "tenant_portal": 1},
    ):
        try:
            tp = prop["tenant_portal"]
            exp = _portal_expires(tp)
            left = (exp - today).days
            if left > PORTAL_NOTICE_DAYS:
                continue
            claimed = await db.properties.find_one_and_update(
                {"id": prop["id"], "tenant_portal.token_hash": tp["token_hash"], "tenant_portal.expiry_notified": {"$exists": False}},
                {"$set": {"tenant_portal.expiry_notified": datetime.now(timezone.utc).isoformat()}},
            )
            if not claimed or left < 0:
                continue  # link już wygasł: nie piszemy po fakcie
            user = await db.users.find_one({"id": prop["user_id"]}, {"_id": 0, "email": 1, "email_verified": 1})
            if not user or user.get("email_verified") is False:
                continue
            subject, html = _portal_expiry_email(prop, exp)
            ok = await asyncio.to_thread(_send_email_sync, user["email"], subject, html)
            if ok is False:
                await db.properties.update_one({"id": prop["id"]}, {"$unset": {"tenant_portal.expiry_notified": ""}})
                continue
            sent += 1
        except Exception as exc:
            log.error("process_portal_expiry(%s): %s", prop.get("id"), exc)
    return sent

async def _reminder_loop() -> None:
    log = logging.getLogger(__name__)
    await asyncio.sleep(30)
    while True:
        try:
            n = await process_reminders()
            if n:
                log.info("Wysłano przypomnienia: %s", n)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.error("Błąd pętli przypomnień: %s", exc)
        try:
            n = await process_rent()
            if n:
                log.info("Wysłano pytania o czynsz: %s", n)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.error("Błąd pętli czynszów: %s", exc)
        try:
            n = await process_portal_expiry()
            if n:
                log.info("Wysłano maile o wygasających linkach: %s", n)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.error("Błąd pętli linków najemcy: %s", exc)
        await asyncio.sleep(900)

@api_router.post("/reminders/send-test")
async def send_test_reminder(user: dict = Depends(get_verified_user)):
    """Wysyła próbną wiadomość, żeby użytkownik sprawdził, że maile docierają (limit: raz na minutę)."""
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    last = user.get("reminder_test_at")
    if isinstance(last, datetime) and (now_utc - last).total_seconds() < 60:
        raise HTTPException(status_code=429, detail="Poczekaj minutę przed kolejną próbą")
    await db.users.update_one({"id": user["id"]}, {"$set": {"reminder_test_at": now_utc}})
    sample = {
        "title": "Przykładowe przypomnienie", "kind": "wlasne", "property_label": "",
        "due_date": (_warsaw_now().date() + timedelta(days=7)).isoformat(),
        "note": "To wiadomość próbna. Tak będą wyglądały Twoje przypomnienia.",
    }
    subject, html = _reminder_email(sample, 7)
    ok = await asyncio.to_thread(_send_email_sync, user["email"], subject, html)
    if ok is False:
        raise HTTPException(status_code=502, detail="Nie udało się wysłać wiadomości. Spróbuj później.")
    return {"ok": True}

# ---------------- Czynsze i zaległości ----------------
import calendar

RENT_ASK_DELAY_DAYS = 1        # pytanie "czy czynsz wpłynął?" dzień po terminie płatności
RENT_FOLLOWUP_DAYS = 4         # jedno ponowienie, jeśli brak odpowiedzi
RENT_TOKEN_DAYS = 60
RENT_MAX_PERIODS = 36
PL_MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec",
             "sierpień", "wrzesień", "październik", "listopad", "grudzień"]
PL_MONTHS_GEN = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca",
                 "sierpnia", "września", "października", "listopada", "grudnia"]
PERIOD_RE = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])$")
RENT_STATUSES = ("pending", "paid", "unpaid")

def _parse_amount(value) -> float:
    """'2 400,50 zł' -> 2400.5. Zwraca 0.0, gdy nie da się odczytać."""
    if isinstance(value, (int, float)):
        return round(float(value), 2) if value > 0 else 0.0
    s = re.sub(r"[^0-9,.\-]", "", str(value or ""))
    if not s:
        return 0.0
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".")
    else:
        s = s.replace(",", ".")
    try:
        v = float(s)
    except ValueError:
        return 0.0
    return round(v, 2) if 0 < v < 10_000_000 else 0.0

RENT_MAX_MONTHLY = 100_000.0

def _check_rent_amount(v: float) -> float:
    if v > RENT_MAX_MONTHLY:
        raise HTTPException(status_code=400, detail="Kwota wygląda na pomyłkę (powyżej 100 000 zł miesięcznie). Sprawdź, czy nie wpisano za dużo cyfr.")
    return v

def _fmt_pln(v: float) -> str:
    s = f"{v:,.2f}".replace(",", " ").replace(".", ",")
    if s.endswith(",00"):
        s = s[:-3]
    return s + " zł"

def _period_parts(period: str):
    m = PERIOD_RE.match(period or "")
    if not m:
        raise HTTPException(status_code=400, detail="Nieprawidłowy miesiąc (oczekiwany format RRRR-MM)")
    return int(m.group(1)), int(m.group(2))

def _period_label(period: str) -> str:
    y, m = _period_parts(period)
    return f"{PL_MONTHS[m - 1]} {y}"

def _period_due(period: str, day: int) -> date_type:
    y, m = _period_parts(period)
    return date_type(y, m, min(max(int(day), 1), calendar.monthrange(y, m)[1]))

def _periods_between(a: str, b: str) -> List[str]:
    ya, ma = _period_parts(a)
    yb, mb = _period_parts(b)
    out = []
    y, m = ya, ma
    while (y, m) <= (yb, mb) and len(out) <= RENT_MAX_PERIODS:
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out

def _public_payment(r: dict) -> dict:
    return {k: v for k, v in r.items() if k not in ("_id", "user_id", "token_hash", "token_hashes", "token_exp", "lock_until")}

def _tracking_defaults(prop: dict) -> dict:
    lt = prop.get("lease_terms") or {}
    try:
        day = int(re.sub(r"\D", "", str(lt.get("payment_day") or ""))[:2] or 0)
    except ValueError:
        day = 0
    if not 1 <= day <= 31:
        day = 10
    amount = _parse_amount(lt.get("rent_amount")) or _parse_amount(prop.get("rent"))
    return {"enabled": False, "day": day, "amount": amount, "start_period": ""}

def _tracking_of(prop: dict) -> dict:
    base = _tracking_defaults(prop)
    tr = prop.get("rent_tracking") or {}
    if tr:
        base.update({k: tr[k] for k in ("enabled", "day", "amount", "start_period") if k in tr})
    return base

async def _ensure_rent_records(prop: dict, today: date_type) -> None:
    tr = _tracking_of(prop)
    if not tr["enabled"] or not tr.get("start_period"):
        return
    cur = today.strftime("%Y-%m")
    if tr["start_period"] > cur:
        return
    periods = _periods_between(tr["start_period"], cur)[-RENT_MAX_PERIODS:]
    for p in periods:
        due = _period_due(p, tr["day"])
        doc = {
            "id": str(uuid.uuid4()), "user_id": prop["user_id"], "property_id": prop["id"],
            "period": p, "due_date": due.isoformat(), "amount": tr["amount"],
            "status": "pending", "ask_count": 0,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.rent_payments.update_one(
            {"property_id": prop["id"], "period": p}, {"$setOnInsert": doc}, upsert=True
        )

def _rent_arrears(records: List[dict], today: date_type) -> dict:
    unpaid = [r for r in records if r.get("status") == "unpaid"]
    unconfirmed = [r for r in records if r.get("status") == "pending" and r["due_date"] < today.isoformat()]
    oldest = min((r["due_date"] for r in unpaid), default=None)
    return {
        "count": len(unpaid),
        "total": round(sum(float(r.get("amount") or 0) for r in unpaid), 2),
        "oldest_days": (today - date_type.fromisoformat(oldest)).days if oldest else 0,
        "periods": sorted(r["period"] for r in unpaid),
        "unconfirmed_count": len(unconfirmed),
    }

class RentTrackingIn(BaseModel):
    enabled: bool
    day: int = Field(10, ge=1, le=31)
    amount: str = ""
    start_period: Optional[str] = None

class RentMarkIn(BaseModel):
    property_id: str
    period: str
    status: str
    paid_date: Optional[str] = None
    paid_amount: Optional[str] = None

class RentBulkIn(BaseModel):
    property_id: str
    from_period: str
    to_period: str
    amount: str = ""

class RentAnswerIn(BaseModel):
    t: str
    answer: str
    paid_date: Optional[str] = None

async def _own_property(user: dict, prop_id: str) -> dict:
    prop = await db.properties.find_one({"id": prop_id, "user_id": user["id"]}, {"_id": 0})
    if not prop:
        raise HTTPException(status_code=404, detail="Nie znaleziono lokalu")
    return prop

@api_router.get("/rent/overview")
async def rent_overview(user: dict = Depends(get_current_user)):
    today = _warsaw_now().date()
    props = await db.properties.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    out = []
    for p in props:
        await _ensure_rent_records(p, today)
        recs = await db.rent_payments.find({"property_id": p["id"], "user_id": user["id"]}, {"_id": 0}).sort("period", -1).to_list(RENT_MAX_PERIODS + 12)
        tr = _tracking_of(p)
        out.append({
            "id": p["id"], "address": p.get("address", ""), "tenant": p.get("tenant", ""),
            "tenant_phone": p.get("tenant_phone", ""), "tenant_email": p.get("tenant_email", ""),
            "occasional": bool((p.get("lease_terms") or {}).get("occasional")),
            "tracking": tr,
            "payments": [_public_payment(r) for r in recs[:24]],
            "arrears": _rent_arrears(recs, today),
            "tenant_new": await db.tenant_reports.count_documents({"property_id": p["id"], "user_id": user["id"], "status": "new"}),
        })
    return {"today": today.isoformat(), "properties": out}

@api_router.put("/rent/properties/{prop_id}")
async def rent_set_tracking(prop_id: str, data: RentTrackingIn, user: dict = Depends(get_current_user)):
    if data.enabled:  # wyłączyć śledzenie można zawsze
        _require_premium(user, "Śledzenie czynszów")
    prop = await _own_property(user, prop_id)
    today = _warsaw_now().date()
    amount = _check_rent_amount(_parse_amount(data.amount))
    if data.enabled and amount <= 0:
        raise HTTPException(status_code=400, detail="Podaj miesięczną kwotę czynszu (większą od zera)")
    start = (data.start_period or "").strip() or today.strftime("%Y-%m")
    _period_parts(start)
    horizon = today.replace(day=1) + timedelta(days=400)
    if start > horizon.strftime("%Y-%m"):
        raise HTTPException(status_code=400, detail="Miesiąc początkowy jest zbyt odległy")
    tr = {"enabled": bool(data.enabled), "day": int(data.day), "amount": amount, "start_period": start}
    await db.properties.update_one({"id": prop_id, "user_id": user["id"]}, {"$set": {"rent_tracking": tr}})
    prop["rent_tracking"] = tr
    await _ensure_rent_records(prop, today)
    return {"ok": True, "tracking": tr}

async def _mark_payment(user: dict, prop: dict, period: str, status: str, paid_date: Optional[str], paid_amount: Optional[str]) -> dict:
    if status not in RENT_STATUSES:
        raise HTTPException(status_code=400, detail="Nieznany status płatności")
    _period_parts(period)
    today = _warsaw_now().date()
    tr = _tracking_of(prop)
    due = _period_due(period, tr["day"])
    set_fields: dict = {"status": status, "updated_at": datetime.now(timezone.utc).isoformat()}
    unset: dict = {}
    existing = await db.rent_payments.find_one({"property_id": prop["id"], "period": period}, {"_id": 0})
    amount = float(existing["amount"]) if existing and existing.get("amount") else tr["amount"]
    if status == "paid":
        try:
            pd = date_type.fromisoformat(paid_date) if paid_date else today
        except ValueError:
            raise HTTPException(status_code=400, detail="Nieprawidłowa data wpłaty")
        if pd > today:
            raise HTTPException(status_code=400, detail="Data wpłaty nie może być w przyszłości")
        pa = _check_rent_amount(_parse_amount(paid_amount)) if paid_amount else amount
        if pa <= 0:
            raise HTTPException(status_code=400, detail="Podaj kwotę wpłaty")
        set_fields.update({"paid_date": pd.isoformat(), "paid_amount": pa})
        if not existing:
            amount = pa
    else:
        unset = {"paid_date": "", "paid_amount": ""}
    base = {
        "id": str(uuid.uuid4()), "user_id": user["id"], "property_id": prop["id"], "period": period,
        "due_date": due.isoformat(), "amount": amount, "ask_count": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.rent_payments.update_one({"property_id": prop["id"], "period": period}, {"$setOnInsert": base}, upsert=True)
    op: dict = {"$set": set_fields}
    if unset:
        op["$unset"] = unset
    await db.rent_payments.update_one({"property_id": prop["id"], "period": period, "user_id": user["id"]}, op)
    return _public_payment(await db.rent_payments.find_one({"property_id": prop["id"], "period": period}, {"_id": 0}))

@api_router.post("/rent/payments/mark")
async def rent_mark(data: RentMarkIn, user: dict = Depends(get_current_user)):
    _require_premium(user, "Śledzenie czynszów")
    prop = await _own_property(user, data.property_id)
    return await _mark_payment(user, prop, data.period, data.status, data.paid_date, data.paid_amount)

@api_router.post("/rent/payments/bulk-paid")
async def rent_bulk_paid(data: RentBulkIn, user: dict = Depends(get_current_user)):
    """Uzupełnienie wcześniejszych miesięcy jako opłaconych (np. na potrzeby podsumowania podatkowego)."""
    _require_premium(user, "Śledzenie czynszów")
    prop = await _own_property(user, data.property_id)
    today = _warsaw_now().date()
    if data.from_period > data.to_period:
        raise HTTPException(status_code=400, detail="Miesiąc początkowy jest późniejszy niż końcowy")
    if data.to_period > today.strftime("%Y-%m"):
        raise HTTPException(status_code=400, detail="Nie można oznaczać przyszłych miesięcy jako opłaconych")
    periods = _periods_between(data.from_period, data.to_period)
    if len(periods) > RENT_MAX_PERIODS:
        raise HTTPException(status_code=400, detail=f"Maksymalnie {RENT_MAX_PERIODS} miesięcy naraz")
    amount = _check_rent_amount(_parse_amount(data.amount)) or _tracking_of(prop)["amount"]
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Podaj kwotę miesięcznego czynszu")
    tr = _tracking_of(prop)
    n = 0
    for p in periods:
        due = _period_due(p, tr["day"])
        paid_on = min(due, today)
        await _mark_payment(user, prop, p, "paid", paid_on.isoformat(), str(amount))
        n += 1
    return {"ok": True, "count": n}

class RentRangeIn(BaseModel):
    property_id: str
    from_period: str
    to_period: str

@api_router.post("/rent/payments/delete-range")
async def rent_delete_range(data: RentRangeIn, user: dict = Depends(get_current_user)):
    """Usuwa wpisy o czynszu z zakresu miesięcy (np. po pomyłce przy uzupełnianiu wpłat)."""
    prop = await _own_property(user, data.property_id)
    _period_parts(data.from_period); _period_parts(data.to_period)
    if data.from_period > data.to_period:
        raise HTTPException(status_code=400, detail="Miesiąc początkowy jest późniejszy niż końcowy")
    res = await db.rent_payments.delete_many({"property_id": prop["id"], "user_id": user["id"],
                                              "period": {"$gte": data.from_period, "$lte": data.to_period}})
    return {"ok": True, "deleted": res.deleted_count}

@api_router.get("/rent/tax")
async def rent_tax(year: Optional[int] = None, user: dict = Depends(get_current_user)):
    _require_premium(user, "Szacunek podatku od najmu")
    today = _warsaw_now().date()
    year = year or today.year
    if not 2000 <= year <= today.year + 1:
        raise HTTPException(status_code=400, detail="Nieprawidłowy rok")
    recs = await db.rent_payments.find(
        {"user_id": user["id"], "status": "paid", "paid_date": {"$gte": f"{year}-01-01", "$lte": f"{year}-12-31"}},
        {"_id": 0},
    ).to_list(5000)
    props = {p["id"]: p for p in await db.properties.find({"user_id": user["id"]}, {"_id": 0, "id": 1, "address": 1}).to_list(500)}
    months = [0.0] * 12
    by_prop: Dict[str, float] = {}
    for r in recs:
        amt = float(r.get("paid_amount") or r.get("amount") or 0)
        months[int(r["paid_date"][5:7]) - 1] += amt
        by_prop[r["property_id"]] = by_prop.get(r["property_id"], 0.0) + amt
    total = round(sum(months), 2)
    low = min(total, 100000.0)
    high = max(total - 100000.0, 0.0)
    tax = round(low * 0.085 + high * 0.125, 2)
    # narastająco: ryczałt za każdy miesiąc (do 20. dnia następnego miesiąca)
    run, prev_tax, monthly = 0.0, 0.0, []
    for i, m in enumerate(months):
        run += m
        cum_tax = min(run, 100000.0) * 0.085 + max(run - 100000.0, 0.0) * 0.125
        monthly.append({"month": i + 1, "label": PL_MONTHS[i], "revenue": round(m, 2), "tax": round(cum_tax - prev_tax, 2)})
        prev_tax = cum_tax
    return {
        "year": year, "total": total, "tax_estimate": tax, "over_limit": total > 100000.0,
        "pit28_deadline": f"{year + 1}-04-30",
        "by_property": [{"property_id": k, "address": props.get(k, {}).get("address", "(usunięty lokal)"), "total": round(v, 2)} for k, v in by_prop.items()],
        "monthly": monthly, "payments_count": len(recs),
    }

# --- mail "czy czynsz wpłynął?" i odpowiedź jednym kliknięciem ---

def _rent_email(prop: dict, rec: dict, raw_token: str, followup: bool) -> tuple:
    frontend = os.environ.get("FRONTEND_URL", "https://lokumpdf.pl").rstrip("/")
    label = _period_label(rec["period"])
    due_pl = date_type.fromisoformat(rec["due_date"]).strftime("%d.%m.%Y")
    tenant = prop.get("tenant") if prop.get("tenant") and prop.get("tenant") != "Brak najemcy" else "najemcy"
    who = f"od {tenant}" if tenant != "najemcy" else "od najemcy"
    subject = ("Ponowne pytanie: " if followup else "") + f"Czy czynsz za {label} wpłynął? ({prop.get('address', '')[:60]})"
    base = f"{frontend}/czynsz/odpowiedz?t={raw_token}"
    btn = "display:inline-block;color:#fff;padding:12px 22px;border-radius:4px;text-decoration:none;font-weight:bold;margin-right:10px"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#111;line-height:1.5">
      <h2 style="margin:0 0 14px">Czy czynsz wpłynął?</h2>
      <p style="margin:0 0 6px"><strong>{html_escape(prop.get('address', ''))}</strong></p>
      <p style="margin:0 0 6px">Czynsz za <strong>{html_escape(label)}</strong> {html_escape(who)}</p>
      <p style="margin:0 0 6px">Termin płatności: <strong>{due_pl}</strong>{' · kwota: <strong>' + html_escape(_fmt_pln(float(rec['amount']))) + '</strong>' if rec.get('amount') else ''}</p>
      {'<p style="margin:10px 0 0;color:#a16207">To ponowne pytanie. Nie dostaliśmy jeszcze odpowiedzi.</p>' if followup else ''}
      <p style="margin:22px 0">
        <a href="{base}&a=paid" style="{btn};background:#15803d">Tak, wpłynął</a>
        <a href="{base}&a=unpaid" style="{btn};background:#b91c1c">Nie wpłynął</a>
      </p>
      <p style="font-size:12px;color:#777">Po kliknięciu zobaczysz krótkie potwierdzenie (bez logowania). Jeśli czynsz nie wpłynął, w panelu podpowiemy kolejne kroki i przygotujemy pismo.
      Dostajesz tę wiadomość, bo włączyłeś(aś) śledzenie czynszu dla tego lokalu. Możesz je wyłączyć w panelu (zakładka Czynsze).
      To pomoc organizacyjna, nie porada prawna ani podatkowa.</p>
    </div>"""
    return subject, html

async def process_rent(now: Optional[datetime] = None) -> int:
    """Tworzy rekordy miesięcy i wysyła pytania „czy czynsz wpłynął?”. Zwraca liczbę wysłanych maili."""
    log = logging.getLogger(__name__)
    now = now or _warsaw_now()
    today = now.date()
    sent = 0
    async for prop in db.properties.find({"rent_tracking.enabled": True}, {"_id": 0}):
        try:
            await _ensure_rent_records(prop, today)
        except Exception as exc:
            log.error("process_rent ensure(%s): %s", prop.get("id"), exc)
    if now.hour < REMINDER_SEND_HOUR:
        return 0
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    async for rec in db.rent_payments.find({"status": "pending", "ask_count": {"$lt": 2}}, {"_id": 0}):
        try:
            due = date_type.fromisoformat(rec["due_date"])
            if (today - due).days < RENT_ASK_DELAY_DAYS:
                continue
            ask_count = int(rec.get("ask_count") or 0)
            if ask_count == 1:
                last = rec.get("last_asked_on")
                if not last or (today - date_type.fromisoformat(last)).days < RENT_FOLLOWUP_DAYS:
                    continue
            if (today - due).days > 45:
                continue  # zbyt stare: nie pytamy, zostaje w panelu do ręcznego potwierdzenia
            prop = await db.properties.find_one({"id": rec["property_id"], "user_id": rec["user_id"]}, {"_id": 0})
            if not prop or not _tracking_of(prop)["enabled"]:
                continue
            claimed = await db.rent_payments.find_one_and_update(
                {"id": rec["id"], "status": "pending", "ask_count": ask_count,
                 "$or": [{"lock_until": {"$exists": False}}, {"lock_until": None}, {"lock_until": {"$lt": now_utc}}]},
                {"$set": {"lock_until": now_utc + timedelta(minutes=10)}},
            )
            if not claimed:
                continue
            user = await db.users.find_one({"id": rec["user_id"]}, {"_id": 0, "email": 1, "email_verified": 1, "plan": 1, "plan_until": 1})
            if not user or user.get("email_verified") is False or not _has_full_access(user):
                await db.rent_payments.update_one({"id": rec["id"]}, {"$unset": {"lock_until": ""}})
                continue
            raw = secrets.token_urlsafe(24)
            subject, html = _rent_email(prop, rec, raw, followup=ask_count == 1)
            ok = await asyncio.to_thread(_send_email_sync, user["email"], subject, html)
            if ok is False:
                continue
            await db.rent_payments.update_one(
                {"id": rec["id"]},
                {"$set": {"ask_count": ask_count + 1, "last_asked_on": today.isoformat(),
                          "token_exp": (datetime.now(timezone.utc) + timedelta(days=RENT_TOKEN_DAYS)).isoformat()},
                 "$addToSet": {"token_hashes": hashlib.sha256(raw.encode()).hexdigest()},
                 "$unset": {"lock_until": ""}},
            )
            sent += 1
        except Exception as exc:
            log.error("process_rent(%s): %s", rec.get("id"), exc)
    return sent

async def _rent_by_token(t: str) -> dict:
    t = (t or "").strip()
    if len(t) < 20 or len(t) > 200:
        raise HTTPException(status_code=404, detail="Ten link jest nieprawidłowy lub wygasł.")
    rec = await db.rent_payments.find_one({"token_hashes": hashlib.sha256(t.encode()).hexdigest()}, {"_id": 0})
    if not rec or not rec.get("token_exp") or rec["token_exp"] < datetime.now(timezone.utc).isoformat():
        raise HTTPException(status_code=404, detail="Ten link jest nieprawidłowy lub wygasł.")
    return rec

@api_router.get("/rent/answer-info")
async def rent_answer_info(t: str):
    rec = await _rent_by_token(t)
    prop = await db.properties.find_one({"id": rec["property_id"]}, {"_id": 0, "address": 1, "tenant": 1}) or {}
    return {
        "address": prop.get("address", ""), "tenant": prop.get("tenant", ""),
        "period_label": _period_label(rec["period"]), "due_date": rec["due_date"],
        "amount": rec.get("amount"), "status": rec.get("status"), "paid_date": rec.get("paid_date"),
    }

@api_router.post("/rent/answer")
async def rent_answer(data: RentAnswerIn):
    rec = await _rent_by_token(data.t)
    if data.answer not in ("paid", "unpaid"):
        raise HTTPException(status_code=400, detail="Nieznana odpowiedź")
    today = _warsaw_now().date()
    upd: dict = {"status": data.answer, "answered_at": datetime.now(timezone.utc).isoformat(), "answered_via": "email"}
    unset: dict = {}
    if data.answer == "paid":
        try:
            pd = date_type.fromisoformat(data.paid_date) if data.paid_date else today
        except ValueError:
            raise HTTPException(status_code=400, detail="Nieprawidłowa data wpłaty")
        if pd > today:
            pd = today
        upd.update({"paid_date": pd.isoformat(), "paid_amount": float(rec.get("amount") or 0)})
    else:
        unset = {"paid_date": "", "paid_amount": ""}
    op: dict = {"$set": upd}
    if unset:
        op["$unset"] = unset
    await db.rent_payments.update_one({"id": rec["id"]}, op)
    return {"ok": True, "status": data.answer, "period_label": _period_label(rec["period"])}


app.include_router(api_router)

def _setup_logging() -> None:
    """Zwykłe wpisy idą na stdout, błędy na stderr. Railway oznacza wszystko ze stderr jako błąd,
    więc dzięki temu na czerwono widać tylko prawdziwe problemy."""
    import sys
    fmt = logging.Formatter("%(asctime)s - %(name)s - %(levelname)s - %(message)s")
    out = logging.StreamHandler(sys.stdout)
    out.addFilter(lambda record: record.levelno < logging.ERROR)
    out.setFormatter(fmt)
    err = logging.StreamHandler(sys.stderr)
    err.setLevel(logging.ERROR)
    err.setFormatter(fmt)
    root = logging.getLogger()
    root.handlers = [out, err]
    root.setLevel(logging.INFO)
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        lg = logging.getLogger(name)
        lg.handlers = []
        lg.propagate = True
    # Ruch HTTP Railway zapisuje sam; tu go pomijamy, bo adresy portalu najemcy zawierają tajny kod.
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)

_setup_logging()
logger = logging.getLogger(__name__)
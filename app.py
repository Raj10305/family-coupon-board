"""
Family Coupon Board — Local/shared web app for family promo codes & card offers
Backend API & Static Server (FastAPI + SQLite)
"""

from contextlib import asynccontextmanager, contextmanager
from datetime import date, datetime, timezone
from pathlib import Path
import random
import re
import sqlite3
from typing import Optional
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import uvicorn

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "coupons.db"
STATIC_DIR = BASE_DIR / "static"

CATEGORIES = [
    "Food",
    "Groceries",
    "Shopping",
    "Travel",
    "Entertainment",
    "Other",
]

BOARD_WORDS = [
    "MANGO",
    "CHAI",
    "TULSI",
    "LOTUS",
    "CEDAR",
    "OLIVE",
    "PEACH",
    "MAPLE",
    "AMBER",
    "CORAL",
]

BOARD_CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9-]{1,22}[A-Z0-9]$")


@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def normalize_board_code(raw: str) -> str:
    cleaned = re.sub(r"\s+", "-", (raw or "").strip().upper())
    if not BOARD_CODE_RE.match(cleaned):
        raise HTTPException(
            status_code=400,
            detail="Board code must be 3–24 letters, numbers, or hyphens (e.g. HOME-482).",
        )
    return cleaned


def init_db() -> None:
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS coupons (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                board_code TEXT NOT NULL DEFAULT 'FAMILY',
                brand TEXT NOT NULL,
                code TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                description TEXT DEFAULT '',
                category TEXT NOT NULL DEFAULT 'Food',
                discount_badge TEXT DEFAULT '',
                link TEXT DEFAULT '',
                expires_at TEXT DEFAULT '',
                submitted_by TEXT DEFAULT '',
                is_used INTEGER NOT NULL DEFAULT 0,
                worked_count INTEGER NOT NULL DEFAULT 0,
                failed_count INTEGER NOT NULL DEFAULT 0,
                copy_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )

        cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(coupons)").fetchall()
        }
        if "is_used" not in cols:
            conn.execute(
                "ALTER TABLE coupons ADD COLUMN is_used INTEGER NOT NULL DEFAULT 0"
            )
        if "board_code" not in cols:
            conn.execute(
                "ALTER TABLE coupons ADD COLUMN board_code TEXT NOT NULL DEFAULT 'FAMILY'"
            )

        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_coupons_board ON coupons(board_code);"
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Family Coupon Board", version="2.1.0", lifespan=lifespan)


class CouponCreate(BaseModel):
    board_code: str
    brand: str
    code: Optional[str] = ""
    title: Optional[str] = ""
    description: Optional[str] = ""
    category: Optional[str] = ""
    link: Optional[str] = ""
    expires_at: Optional[str] = ""
    submitted_by: Optional[str] = ""


def guess_category(brand: str, title: str, chosen: str) -> str:
    if chosen and chosen in CATEGORIES:
        return chosen
    text = f"{brand} {title}".lower()
    if any(k in text for k in ("domino", "pizza", "swiggy", "zomato", "uber eats", "kfc", "mcd", "burger", "starbucks", "dine", "cafe", "restaurant")):
        return "Food"
    if any(k in text for k in ("blinkit", "zepto", "instamart", "bigbasket", "instacart", "grocer", "milk", "fresh")):
        return "Groceries"
    if any(k in text for k in ("makemytrip", "uber", "ola", "irctc", "indigo", "booking", "airbnb", "flight", "hotel", "lounge")):
        return "Travel"
    if any(k in text for k in ("bookmyshow", "pvr", "inox", "movie", "netflix", "spotify", "steam", "xbox", "playstation")):
        return "Entertainment"
    if any(k in text for k in ("amazon", "flipkart", "myntra", "ajio", "nykaa", "nike", "ikea", "meesho", "croma", "reliance")):
        return "Shopping"
    return "Other"


def validate_optional_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if not url:
        return ""
    if not re.match(r"^https?://", url, re.IGNORECASE):
        url = "https://" + url
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc or "." not in parsed.netloc:
        raise HTTPException(status_code=400, detail="Invalid link format.")
    return url[:300]


def validate_optional_date(raw_date: str) -> str:
    val = (raw_date or "").strip()
    if not val:
        return ""
    try:
        return date.fromisoformat(val).isoformat()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date.")


def serialize_coupon(row: sqlite3.Row, today_iso: str) -> dict:
    item = dict(row)
    date_expired = bool(item["expires_at"]) and item["expires_at"] < today_iso
    item["is_used"] = bool(item.get("is_used", 0))
    item["has_code"] = bool((item.get("code") or "").strip())
    item["date_expired"] = date_expired
    item["is_inactive"] = item["is_used"] or date_expired
    return item


@app.post("/api/boards/generate")
def generate_board_code():
    with get_db() as conn:
        for _ in range(25):
            candidate = f"{random.choice(BOARD_WORDS)}-{random.randint(100, 999)}"
            exists = conn.execute(
                "SELECT 1 FROM coupons WHERE board_code = ? LIMIT 1", (candidate,)
            ).fetchone()
            if not exists:
                return {"board_code": candidate}
    return {"board_code": f"HOME-{random.randint(1000, 9999)}"}


@app.get("/api/coupons")
def list_coupons(
    board: str = Query(..., description="Shared family board code"),
    q: Optional[str] = Query(default=None, max_length=100),
    category: Optional[str] = Query(default=None),
):
    board_code = normalize_board_code(board)
    today_iso = date.today().isoformat()
    clauses = ["board_code = ?"]
    params: list = [board_code]

    if q and q.strip():
        term = f"%{q.strip()}%"
        clauses.append(
            "(brand LIKE ? OR title LIKE ? OR code LIKE ? OR description LIKE ? OR submitted_by LIKE ?)"
        )
        params.extend([term, term, term, term, term])

    if category and category != "All":
        clauses.append("category = ?")
        params.append(category)

    where_sql = f"WHERE {' AND '.join(clauses)}"

    with get_db() as conn:
        rows = conn.execute(
            f"SELECT * FROM coupons {where_sql} ORDER BY is_used ASC, created_at DESC, id DESC",
            params,
        ).fetchall()

    coupons = [serialize_coupon(r, today_iso) for r in rows]
    return {"board_code": board_code, "coupons": coupons}


@app.post("/api/coupons", status_code=201)
def create_coupon(payload: CouponCreate):
    board_code = normalize_board_code(payload.board_code)
    brand = (payload.brand or "").strip()
    code = (payload.code or "").strip()
    title = (payload.title or "").strip()[:160]
    description = (payload.description or "").strip()[:400]
    submitted_by = (payload.submitted_by or "").strip()[:30]

    if not brand:
        raise HTTPException(status_code=400, detail="Add where the offer is for (e.g. Domino's, Flipkart).")
    if not code and not title:
        raise HTTPException(
            status_code=400,
            detail="Enter either a promo code or what the card/discount offer is.",
        )

    category = guess_category(brand, title, (payload.category or "").strip())
    link = validate_optional_url(payload.link or "")
    expires_at = validate_optional_date(payload.expires_at or "")
    now_iso = datetime.now(timezone.utc).isoformat()
    today_iso = date.today().isoformat()

    with get_db() as conn:
        cursor = conn.execute(
            """
            INSERT INTO coupons (
                board_code, brand, code, title, description, category,
                link, expires_at, submitted_by, is_used,
                worked_count, failed_count, copy_count, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?)
            """,
            (
                board_code,
                brand[:60],
                code[:60],
                title,
                description,
                category,
                link,
                expires_at,
                submitted_by,
                now_iso,
            ),
        )
        row = conn.execute("SELECT * FROM coupons WHERE id = ?", (cursor.lastrowid,)).fetchone()

    return {"coupon": serialize_coupon(row, today_iso)}


@app.post("/api/coupons/{coupon_id}/worked")
def mark_worked(coupon_id: int, board: str = Query(...)):
    board_code = normalize_board_code(board)
    today_iso = date.today().isoformat()
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM coupons WHERE id = ? AND board_code = ?",
            (coupon_id, board_code),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Coupon not found on this board.")
        conn.execute(
            "UPDATE coupons SET worked_count = worked_count + 1, is_used = 0 WHERE id = ? AND board_code = ?",
            (coupon_id, board_code),
        )
        updated = conn.execute("SELECT * FROM coupons WHERE id = ?", (coupon_id,)).fetchone()
    return {"coupon": serialize_coupon(updated, today_iso)}


@app.post("/api/coupons/{coupon_id}/toggle-used")
def toggle_used(coupon_id: int, board: str = Query(...)):
    board_code = normalize_board_code(board)
    today_iso = date.today().isoformat()
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM coupons WHERE id = ? AND board_code = ?",
            (coupon_id, board_code),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Coupon not found on this board.")
        next_val = 0 if row["is_used"] else 1
        conn.execute(
            "UPDATE coupons SET is_used = ? WHERE id = ? AND board_code = ?",
            (next_val, coupon_id, board_code),
        )
        updated = conn.execute("SELECT * FROM coupons WHERE id = ?", (coupon_id,)).fetchone()
    return {"coupon": serialize_coupon(updated, today_iso)}


@app.delete("/api/coupons/{coupon_id}")
def delete_coupon(coupon_id: int, board: str = Query(...)):
    board_code = normalize_board_code(board)
    with get_db() as conn:
        conn.execute(
            "DELETE FROM coupons WHERE id = ? AND board_code = ?",
            (coupon_id, board_code),
        )
    return {"ok": True}


STATIC_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def serve_index():
    return FileResponse(str(STATIC_DIR / "index.html"))


if __name__ == "__main__":
    init_db()
    uvicorn.run(app, host="0.0.0.0", port=8000)

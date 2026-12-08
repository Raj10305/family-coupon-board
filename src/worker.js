/**
 * Family Coupon Board — Cloudflare Worker + D1 (Cloud SQLite)
 */

import { APP_JS, INDEX_HTML, STYLES_CSS } from "./assets.js";

const CATEGORIES = new Set([
  "Food",
  "Groceries",
  "Shopping",
  "Travel",
  "Entertainment",
  "Other",
]);

const BOARD_WORDS = [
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
];

const BOARD_CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,22}[A-Z0-9]$/;

let schemaInitialized = false;

async function ensureSchema(db) {
  if (schemaInitialized) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS coupons (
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
      )`
    )
    .run();
  await db
    .prepare("CREATE INDEX IF NOT EXISTS idx_coupons_board ON coupons(board_code)")
    .run();
  schemaInitialized = true;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function errorResponse(detail, status = 400) {
  return jsonResponse({ detail }, status);
}

function normalizeBoardCode(raw) {
  const cleaned = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-");
  if (!BOARD_CODE_RE.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function guessCategory(brand, title, chosen) {
  if (chosen && CATEGORIES.has(chosen)) return chosen;
  const text = `${brand} ${title}`.toLowerCase();
  if (
    [
      "domino",
      "pizza",
      "swiggy",
      "zomato",
      "uber eats",
      "kfc",
      "mcd",
      "burger",
      "starbucks",
      "dine",
      "cafe",
      "restaurant",
    ].some((k) => text.includes(k))
  ) {
    return "Food";
  }
  if (
    ["blinkit", "zepto", "instamart", "bigbasket", "instacart", "grocer", "milk", "fresh"].some(
      (k) => text.includes(k)
    )
  ) {
    return "Groceries";
  }
  if (
    ["makemytrip", "uber", "ola", "irctc", "indigo", "booking", "airbnb", "flight", "hotel", "lounge"].some(
      (k) => text.includes(k)
    )
  ) {
    return "Travel";
  }
  if (
    ["bookmyshow", "pvr", "inox", "movie", "netflix", "spotify", "steam", "xbox", "playstation"].some(
      (k) => text.includes(k)
    )
  ) {
    return "Entertainment";
  }
  if (
    ["amazon", "flipkart", "myntra", "ajio", "nykaa", "nike", "ikea", "meesho", "croma", "reliance"].some(
      (k) => text.includes(k)
    )
  ) {
    return "Shopping";
  }
  return "Other";
}

function validateOptionalUrl(rawUrl) {
  let url = String(rawUrl || "").trim();
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) {
    url = "https://" + url;
  }
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname.includes(".")) {
      return null;
    }
    return url.slice(0, 300);
  } catch {
    return null;
  }
}

function validateOptionalDate(rawDate) {
  const val = String(rawDate || "").trim();
  if (!val) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return null;
  const d = new Date(`${val}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return val;
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function serializeCoupon(row, todayIso) {
  const isUsed = Boolean(row.is_used);
  const dateExpired = Boolean(row.expires_at) && row.expires_at < todayIso;
  const hasCode = Boolean(String(row.code || "").trim());
  return {
    ...row,
    is_used: isUsed,
    has_code: hasCode,
    date_expired: dateExpired,
    is_inactive: isUsed || dateExpired,
  };
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const { pathname } = url;

      // Serve static UI files
      if (pathname === "/" || pathname === "/index.html") {
        return new Response(INDEX_HTML, {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
      if (pathname === "/static/styles.css" || pathname === "/styles.css") {
        return new Response(STYLES_CSS, {
          headers: { "Content-Type": "text/css; charset=utf-8" },
        });
      }
      if (pathname === "/static/app.js" || pathname === "/app.js") {
        return new Response(APP_JS, {
          headers: { "Content-Type": "application/javascript; charset=utf-8" },
        });
      }

      if (!pathname.startsWith("/api/")) {
        return new Response("Not Found", { status: 404 });
      }

      await ensureSchema(env.DB);
      const todayIso = todayIsoDate();

      // POST /api/boards/generate
      if (pathname === "/api/boards/generate" && request.method === "POST") {
        for (let i = 0; i < 25; i++) {
          const word = BOARD_WORDS[Math.floor(Math.random() * BOARD_WORDS.length)];
          const num = Math.floor(100 + Math.random() * 900);
          const candidate = `${word}-${num}`;
          const existing = await env.DB.prepare(
            "SELECT 1 FROM coupons WHERE board_code = ? LIMIT 1"
          )
            .bind(candidate)
            .first();
          if (!existing) {
            return jsonResponse({ board_code: candidate });
          }
        }
        const fallback = `HOME-${Math.floor(1000 + Math.random() * 9000)}`;
        return jsonResponse({ board_code: fallback });
      }

      // GET /api/coupons
      if (pathname === "/api/coupons" && request.method === "GET") {
        const boardCode = normalizeBoardCode(url.searchParams.get("board"));
        if (!boardCode) {
          return errorResponse(
            "Board code must be 3–24 letters, numbers, or hyphens (e.g. HOME-482)."
          );
        }

        const q = (url.searchParams.get("q") || "").trim();
        const category = (url.searchParams.get("category") || "").trim();

        const clauses = ["board_code = ?"];
        const params = [boardCode];

        if (q) {
          const term = `%${q.slice(0, 100)}%`;
          clauses.push(
            "(brand LIKE ? OR title LIKE ? OR code LIKE ? OR description LIKE ? OR submitted_by LIKE ?)"
          );
          params.push(term, term, term, term, term);
        }

        if (category && category !== "All") {
          clauses.push("category = ?");
          params.push(category);
        }

        const sql = `SELECT * FROM coupons WHERE ${clauses.join(
          " AND "
        )} ORDER BY is_used ASC, created_at DESC, id DESC`;

        const { results } = await env.DB.prepare(sql).bind(...params).all();
        const coupons = (results || []).map((r) => serializeCoupon(r, todayIso));
        return jsonResponse({ board_code: boardCode, coupons });
      }

      // POST /api/coupons
      if (pathname === "/api/coupons" && request.method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return errorResponse("Invalid JSON body.");
        }

        const boardCode = normalizeBoardCode(body.board_code);
        if (!boardCode) {
          return errorResponse(
            "Board code must be 3–24 letters, numbers, or hyphens (e.g. HOME-482)."
          );
        }

        const brand = String(body.brand || "").trim().slice(0, 60);
        const code = String(body.code || "").trim().slice(0, 60);
        const title = String(body.title || "").trim().slice(0, 160);
        const description = String(body.description || "").trim().slice(0, 400);
        const submittedBy = String(body.submitted_by || "").trim().slice(0, 30);

        if (!brand) {
          return errorResponse("Add where the offer is for (e.g. Domino's, Flipkart).");
        }
        if (!code && !title) {
          return errorResponse("Enter either a promo code or what the card/discount offer is.");
        }

        const link = validateOptionalUrl(body.link);
        if (link === null) {
          return errorResponse("Invalid link format.");
        }

        const expiresAt = validateOptionalDate(body.expires_at);
        if (expiresAt === null) {
          return errorResponse("Invalid expiration date.");
        }

        const category = guessCategory(brand, title, String(body.category || "").trim());
        const nowIso = new Date().toISOString();

        const inserted = await env.DB.prepare(
          `INSERT INTO coupons (
            board_code, brand, code, title, description, category,
            link, expires_at, submitted_by, is_used,
            worked_count, failed_count, copy_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?)
          RETURNING *`
        )
          .bind(
            boardCode,
            brand,
            code,
            title,
            description,
            category,
            link,
            expiresAt,
            submittedBy,
            nowIso
          )
          .first();

        return jsonResponse({ coupon: serializeCoupon(inserted, todayIso) }, 201);
      }

      // Match /api/coupons/:id, /api/coupons/:id/worked, /api/coupons/:id/toggle-used
      const itemMatch = pathname.match(
        /^\/api\/coupons\/(\d+)(?:\/(worked|toggle-used))?$/
      );
      if (itemMatch) {
        const couponId = Number(itemMatch[1]);
        const subAction = itemMatch[2] || null;
        const boardCode = normalizeBoardCode(url.searchParams.get("board"));
        if (!boardCode) {
          return errorResponse("Valid board code is required.");
        }

        if (subAction === "worked" && request.method === "POST") {
          const updated = await env.DB.prepare(
            "UPDATE coupons SET worked_count = worked_count + 1, is_used = 0 WHERE id = ? AND board_code = ? RETURNING *"
          )
            .bind(couponId, boardCode)
            .first();
          if (!updated) {
            return errorResponse("Coupon not found on this board.", 404);
          }
          return jsonResponse({ coupon: serializeCoupon(updated, todayIso) });
        }

        if (subAction === "toggle-used" && request.method === "POST") {
          const updated = await env.DB.prepare(
            "UPDATE coupons SET is_used = CASE WHEN is_used = 1 THEN 0 ELSE 1 END WHERE id = ? AND board_code = ? RETURNING *"
          )
            .bind(couponId, boardCode)
            .first();
          if (!updated) {
            return errorResponse("Coupon not found on this board.", 404);
          }
          return jsonResponse({ coupon: serializeCoupon(updated, todayIso) });
        }

        if (!subAction && request.method === "DELETE") {
          await env.DB.prepare("DELETE FROM coupons WHERE id = ? AND board_code = ?")
            .bind(couponId, boardCode)
            .run();
          return jsonResponse({ ok: true });
        }
      }

      return errorResponse("Not found", 404);
    } catch (err) {
      console.error(JSON.stringify({ event: "worker_error", message: String(err?.message || err) }));
      return errorResponse("Internal server error.", 500);
    }
  },
};

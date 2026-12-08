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
);

CREATE INDEX IF NOT EXISTS idx_coupons_board ON coupons(board_code);

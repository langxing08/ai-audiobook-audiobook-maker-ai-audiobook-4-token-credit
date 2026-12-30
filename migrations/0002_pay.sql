-- Orders and the tier limits the Worker enforces. Sales are closed at
-- launch, so the Worker answers payment_not_connected until the owner turns
-- selling on; the schema is in place so checkout can go live without
-- another migration. plan_snapshot keeps the offered tier, period, price and
-- limits exactly as they were at checkout time.
CREATE TABLE IF NOT EXISTS pay_orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_order_id TEXT,
  user_id TEXT,
  tier_id TEXT NOT NULL,
  period TEXT NOT NULL,
  amount_usd_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'pending',
  plan_snapshot TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pay_plans (
  tier_id TEXT PRIMARY KEY,
  monthly_credits INTEGER NOT NULL,
  single_book_limit_chars INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 0
);

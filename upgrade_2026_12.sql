-- ADDITIVE upgrade only: keeps existing users, restaurants, products and orders.
-- Back up PostgreSQL before applying this migration.
ALTER TABLE products ADD COLUMN IF NOT EXISTS continent VARCHAR(80) NOT NULL DEFAULT 'Africa';
ALTER TABLE products ADD COLUMN IF NOT EXISTS country VARCHAR(100) NOT NULL DEFAULT 'Nigeria';
ALTER TABLE products ADD COLUMN IF NOT EXISTS cuisine VARCHAR(120) NOT NULL DEFAULT 'Nigerian';
ALTER TABLE products ADD COLUMN IF NOT EXISTS currency_code CHAR(3) NOT NULL DEFAULT 'NGN';
ALTER TABLE products ADD COLUMN IF NOT EXISTS price_amount NUMERIC(14,2);
UPDATE products SET price_amount = price_ngn WHERE price_amount IS NULL;
ALTER TABLE products ALTER COLUMN price_amount SET DEFAULT 0;
ALTER TABLE products ALTER COLUMN price_amount SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_world_food ON products(continent,country,cuisine);

CREATE TABLE IF NOT EXISTS passkey_credentials (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 credential_id TEXT NOT NULL UNIQUE,
 public_key BYTEA NOT NULL,
 counter BIGINT NOT NULL DEFAULT 0,
 transports TEXT[] NOT NULL DEFAULT '{}',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkey_credentials(user_id);

CREATE TABLE IF NOT EXISTS payment_methods (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 display_name VARCHAR(120) NOT NULL,
 method_type VARCHAR(40) NOT NULL,
 currency_code CHAR(3) NOT NULL DEFAULT 'NGN',
 instructions TEXT NOT NULL DEFAULT '',
 account_name VARCHAR(160),
 account_number VARCHAR(80),
 bank_name VARCHAR(160),
 provider_code VARCHAR(80),
 enabled BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_methods_enabled ON payment_methods(enabled);

-- Multi-currency price snapshots for new orders; legacy NGN columns remain intact.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS currency_code CHAR(3) NOT NULL DEFAULT 'NGN';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal_amount NUMERIC(14,2);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(14,2);
UPDATE orders SET subtotal_amount=subtotal_ngn WHERE subtotal_amount IS NULL;
UPDATE orders SET total_amount=total_ngn WHERE total_amount IS NULL;
ALTER TABLE orders ALTER COLUMN subtotal_amount SET DEFAULT 0;
ALTER TABLE orders ALTER COLUMN subtotal_amount SET NOT NULL;
ALTER TABLE orders ALTER COLUMN total_amount SET DEFAULT 0;
ALTER TABLE orders ALTER COLUMN total_amount SET NOT NULL;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unit_price_amount NUMERIC(14,2);
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS currency_code CHAR(3) NOT NULL DEFAULT 'NGN';
UPDATE order_items SET unit_price_amount=unit_price_ngn WHERE unit_price_amount IS NULL;
ALTER TABLE order_items ALTER COLUMN unit_price_amount SET DEFAULT 0;
ALTER TABLE order_items ALTER COLUMN unit_price_amount SET NOT NULL;

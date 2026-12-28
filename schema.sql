CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 name VARCHAR(120) NOT NULL,
 email VARCHAR(255) NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 role VARCHAR(20) NOT NULL CHECK (role IN ('customer','restaurant','delivery','admin','support','finance')),
 status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','suspended')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurants (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id UUID NOT NULL REFERENCES users(id),
 name VARCHAR(160) NOT NULL,
 description TEXT,
 address TEXT NOT NULL,
 city VARCHAR(100) NOT NULL DEFAULT 'Kano',
 status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
 commission_percent NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (commission_percent BETWEEN 0 AND 50),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
 name VARCHAR(160) NOT NULL,
 description TEXT,
 category VARCHAR(80) NOT NULL,
 price_ngn NUMERIC(12,2) NOT NULL CHECK (price_ngn >= 0),
 image_url TEXT,
 is_available BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id UUID NOT NULL REFERENCES users(id),
 restaurant_id UUID NOT NULL REFERENCES restaurants(id),
 delivery_address TEXT NOT NULL,
 subtotal_ngn NUMERIC(12,2) NOT NULL CHECK (subtotal_ngn >= 0),
 delivery_fee_ngn NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (delivery_fee_ngn >= 0),
 total_ngn NUMERIC(12,2) NOT NULL CHECK (total_ngn >= 0),
 status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','preparing','ready','picked_up','delivered','cancelled')),
 payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','pending','paid','refunded','failed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
 product_id UUID REFERENCES products(id) ON DELETE SET NULL,
 product_name VARCHAR(160) NOT NULL,
 quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
 unit_price_ngn NUMERIC(12,2) NOT NULL CHECK (unit_price_ngn >= 0)
);

CREATE TABLE IF NOT EXISTS deliveries (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id UUID NOT NULL UNIQUE REFERENCES orders(id),
 agent_id UUID REFERENCES users(id),
 status VARCHAR(30) NOT NULL DEFAULT 'unassigned',
 pickup_notes TEXT,
 delivered_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id UUID NOT NULL REFERENCES orders(id),
 provider VARCHAR(40) NOT NULL,
 provider_reference VARCHAR(160) UNIQUE,
 amount_ngn NUMERIC(12,2) NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'pending',
 verified_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_tickets (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id UUID NOT NULL REFERENCES users(id),
 order_id UUID REFERENCES orders(id),
 subject VARCHAR(180) NOT NULL,
 message TEXT NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'open',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_restaurant ON products(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON orders(restaurant_id, created_at DESC);

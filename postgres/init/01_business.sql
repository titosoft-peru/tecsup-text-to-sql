-- Business tables (same as original project)
CREATE TABLE IF NOT EXISTS customers (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    first_name  VARCHAR(100) NOT NULL,
    last_name   VARCHAR(100) NOT NULL,
    email       VARCHAR(255) UNIQUE NOT NULL,
    state       VARCHAR(50),
    status      VARCHAR(20) DEFAULT 'active',
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(255) NOT NULL,
    description     TEXT,
    category        VARCHAR(100),
    price           NUMERIC(10,2) NOT NULL,
    stock_quantity  INT DEFAULT 0,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id  UUID REFERENCES customers(id),
    vendedor_id  UUID,
    order_date   TIMESTAMP DEFAULT NOW(),
    status       VARCHAR(20) DEFAULT 'pending',
    total_amount NUMERIC(10,2) DEFAULT 0
);

CREATE TABLE IF NOT EXISTS order_items (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id    UUID REFERENCES orders(id) ON DELETE CASCADE,
    product_id  UUID REFERENCES products(id),
    quantity    INT NOT NULL,
    unit_price  NUMERIC(10,2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_vendedor_id ON orders(vendedor_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

-- Sample data
INSERT INTO customers (first_name, last_name, email, state, status) VALUES
  ('Alice', 'Johnson', 'alice@example.com', 'California', 'active'),
  ('Bob', 'Smith', 'bob@example.com', 'Texas', 'active'),
  ('Carol', 'White', 'carol@example.com', 'California', 'inactive'),
  ('David', 'Brown', 'david@example.com', 'New York', 'active'),
  ('Eve', 'Davis', 'eve@example.com', 'Texas', 'active')
ON CONFLICT DO NOTHING;

INSERT INTO products (name, description, category, price, stock_quantity) VALUES
  ('Laptop Pro', 'High performance laptop', 'Electronics', 1299.99, 50),
  ('Wireless Mouse', 'Ergonomic wireless mouse', 'Electronics', 29.99, 200),
  ('Standing Desk', 'Adjustable height desk', 'Furniture', 599.99, 30),
  ('Notebook Set', 'Pack of 3 notebooks', 'Stationery', 14.99, 500),
  ('Coffee Maker', 'Automatic coffee machine', 'Appliances', 89.99, 75)
ON CONFLICT DO NOTHING;

-- UUIDs de vendedores (definidos en 02_auth.sql):
--   Carlos Vendedor : b0000000-0000-0000-0000-000000000002
--   Lucia Vendedora : b0000000-0000-0000-0000-000000000003
INSERT INTO orders (id, customer_id, vendedor_id, order_date, status, total_amount) VALUES
  ('a0000000-0000-0000-0000-000000000001', (SELECT id FROM customers WHERE email = 'alice@example.com'),  'b0000000-0000-0000-0000-000000000002', '2026-01-15 10:30:00', 'completed',  1329.98),
  ('a0000000-0000-0000-0000-000000000002', (SELECT id FROM customers WHERE email = 'bob@example.com'),    'b0000000-0000-0000-0000-000000000002', '2026-01-22 14:15:00', 'completed',   599.99),
  ('a0000000-0000-0000-0000-000000000003', (SELECT id FROM customers WHERE email = 'carol@example.com'),  'b0000000-0000-0000-0000-000000000003', '2026-02-03 09:00:00', 'completed',   134.96),
  ('a0000000-0000-0000-0000-000000000004', (SELECT id FROM customers WHERE email = 'david@example.com'),  'b0000000-0000-0000-0000-000000000002', '2026-02-18 16:45:00', 'pending',    1299.99),
  ('a0000000-0000-0000-0000-000000000005', (SELECT id FROM customers WHERE email = 'eve@example.com'),    'b0000000-0000-0000-0000-000000000003', '2026-03-05 11:20:00', 'completed',    59.98),
  ('a0000000-0000-0000-0000-000000000006', (SELECT id FROM customers WHERE email = 'alice@example.com'),  NULL,                                  '2026-03-14 08:50:00', 'completed',   104.98),
  ('a0000000-0000-0000-0000-000000000007', (SELECT id FROM customers WHERE email = 'bob@example.com'),    'b0000000-0000-0000-0000-000000000002', '2026-04-02 13:10:00', 'processing', 1899.98),
  ('a0000000-0000-0000-0000-000000000008', (SELECT id FROM customers WHERE email = 'david@example.com'),  'b0000000-0000-0000-0000-000000000003', '2026-04-20 17:30:00', 'completed',    74.95),
  ('a0000000-0000-0000-0000-000000000009', (SELECT id FROM customers WHERE email = 'carol@example.com'),  'b0000000-0000-0000-0000-000000000003', '2026-05-07 12:00:00', 'pending',     119.98),
  ('a0000000-0000-0000-0000-000000000010', (SELECT id FROM customers WHERE email = 'eve@example.com'),    'b0000000-0000-0000-0000-000000000003', '2026-05-12 15:40:00', 'completed',  1299.99)
ON CONFLICT DO NOTHING;

INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES
  -- Orden 1: Alice compra Laptop Pro + Wireless Mouse
  ('a0000000-0000-0000-0000-000000000001', (SELECT id FROM products WHERE name = 'Laptop Pro'),      1, 1299.99),
  ('a0000000-0000-0000-0000-000000000001', (SELECT id FROM products WHERE name = 'Wireless Mouse'),  1,   29.99),
  -- Orden 2: Bob compra Standing Desk
  ('a0000000-0000-0000-0000-000000000002', (SELECT id FROM products WHERE name = 'Standing Desk'),   1,  599.99),
  -- Orden 3: Carol compra Notebook Set x3 + Coffee Maker
  ('a0000000-0000-0000-0000-000000000003', (SELECT id FROM products WHERE name = 'Notebook Set'),    3,   14.99),
  ('a0000000-0000-0000-0000-000000000003', (SELECT id FROM products WHERE name = 'Coffee Maker'),    1,   89.99),
  -- Orden 4: David compra Laptop Pro
  ('a0000000-0000-0000-0000-000000000004', (SELECT id FROM products WHERE name = 'Laptop Pro'),      1, 1299.99),
  -- Orden 5: Eve compra Wireless Mouse x2
  ('a0000000-0000-0000-0000-000000000005', (SELECT id FROM products WHERE name = 'Wireless Mouse'),  2,   29.99),
  -- Orden 6: Alice compra Coffee Maker + Notebook Set
  ('a0000000-0000-0000-0000-000000000006', (SELECT id FROM products WHERE name = 'Coffee Maker'),    1,   89.99),
  ('a0000000-0000-0000-0000-000000000006', (SELECT id FROM products WHERE name = 'Notebook Set'),    1,   14.99),
  -- Orden 7: Bob compra Laptop Pro + Standing Desk
  ('a0000000-0000-0000-0000-000000000007', (SELECT id FROM products WHERE name = 'Laptop Pro'),      1, 1299.99),
  ('a0000000-0000-0000-0000-000000000007', (SELECT id FROM products WHERE name = 'Standing Desk'),   1,  599.99),
  -- Orden 8: David compra Notebook Set x5
  ('a0000000-0000-0000-0000-000000000008', (SELECT id FROM products WHERE name = 'Notebook Set'),    5,   14.99),
  -- Orden 9: Carol compra Wireless Mouse + Coffee Maker
  ('a0000000-0000-0000-0000-000000000009', (SELECT id FROM products WHERE name = 'Wireless Mouse'),  1,   29.99),
  ('a0000000-0000-0000-0000-000000000009', (SELECT id FROM products WHERE name = 'Coffee Maker'),    1,   89.99),
  -- Orden 10: Eve compra Laptop Pro
  ('a0000000-0000-0000-0000-000000000010', (SELECT id FROM products WHERE name = 'Laptop Pro'),      1, 1299.99)
ON CONFLICT DO NOTHING;

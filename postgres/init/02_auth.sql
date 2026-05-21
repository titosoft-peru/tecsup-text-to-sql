-- Auth tables
CREATE TABLE IF NOT EXISTS users (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email          VARCHAR(255) UNIQUE NOT NULL,
    password_hash  VARCHAR(255) NOT NULL,
    full_name      VARCHAR(255),
    roles          TEXT[] DEFAULT ARRAY['vendedor'],
    is_active      BOOLEAN DEFAULT TRUE,
    created_at     TIMESTAMP DEFAULT NOW(),
    updated_at     TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(255) NOT NULL,
    expires_at  TIMESTAMP NOT NULL,
    revoked     BOOLEAN DEFAULT FALSE,
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Usuarios semilla con UUIDs fijos
-- Contraseñas: Admin1234 / Gerente1234 / Vendedor1234
INSERT INTO users (id, email, password_hash, full_name, roles) VALUES
  ('b0000000-0000-0000-0000-000000000000', 'tito@email.com',        '$2a$12$ae5F8x0TPumRHcPL2r7cTOVyUGRYDpMrO26TUoLlz8938zn7yeSXa', 'Tito Admin',      ARRAY['admin']),
  ('b0000000-0000-0000-0000-000000000001', 'gerente@empresa.com',   '$2a$12$tRdmTG30/aZ2OpdrORw4.OcuCrTQt3YpVNs2WNuX32rJNvb1aguxS', 'Ana Gerente',     ARRAY['gerente']),
  ('b0000000-0000-0000-0000-000000000002', 'vendedor1@empresa.com', '$2a$12$1eJknCNN0T015qAGZC3NoObDtssSHkzHAa63j00dD.i6BjD4M93ne', 'Carlos Vendedor', ARRAY['vendedor']),
  ('b0000000-0000-0000-0000-000000000003', 'vendedor2@empresa.com', '$2a$12$eweab8YL9ghd4h2/8pV4.OrHQhA6X.BpFjRFbgczwOx5xBDee.jU2', 'Lucia Vendedora', ARRAY['vendedor'])
ON CONFLICT DO NOTHING;

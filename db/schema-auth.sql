-- BBR Pay: base própria para autenticação e perfis.
-- Aplicar apenas na nova base PostgreSQL, nunca na base antiga.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub text UNIQUE,
  email text UNIQUE,
  email_verified boolean NOT NULL DEFAULT false,
  full_name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  full_name text,
  email text,
  role text NOT NULL DEFAULT 'buyer'
    CHECK (role IN ('buyer','seller','admin','support')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS app_users_email_idx ON app_users(email);
CREATE INDEX IF NOT EXISTS profiles_role_idx ON profiles(role);

-- O papel é atribuído no servidor. O fluxo OAuth público cria sempre buyer.
-- Não existe endpoint público para promover uma conta a admin.

"use strict";

const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const { OAuth2Client } = require("google-auth-library");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");
const required = ["DATABASE_URL", "SESSION_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_CALLBACK_URL"];
const missing = required.filter((key) => !process.env[key]);
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined
    })
  : null;

const google = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_CALLBACK_URL
);

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

if (pool && process.env.SESSION_SECRET) {
  app.use(session({
    name: "bbrpay.sid",
    store: new PgSession({
      pool,
      tableName: "user_sessions",
      createTableIfMissing: true,
      pruneSessionInterval: 15 * 60
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000
    }
  }));
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false
});

function safeUser(row) {
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    avatar_url: row.avatar_url || null,
    role: row.role
  };
}

app.get("/api/health", async (_req, res) => {
  if (!pool) return res.status(503).json({ ok: false, app: "BBR Pay", database: "not_configured", missing });
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, app: "BBR Pay", status: "online", database: "connected", auth: "google_oauth" });
  } catch (error) {
    console.error("Health database check failed:", error.message);
    res.status(503).json({ ok: false, app: "BBR Pay", database: "unavailable" });
  }
});

app.get("/auth/google", authLimiter, (_req, res) => {
  if (missing.length) return res.status(503).send("A autenticação ainda não está configurada no servidor.");
  const state = crypto.randomBytes(24).toString("hex");
  _req.session.oauthState = state;
  const url = google.generateAuthUrl({
    access_type: "online",
    scope: ["openid", "email", "profile"],
    include_granted_scopes: true,
    state
  });
  res.redirect(url);
});

app.get("/auth/google/callback", authLimiter, async (req, res) => {
  try {
    if (!req.session || !req.session.oauthState || req.query.state !== req.session.oauthState) {
      return res.status(400).send("Pedido de autenticação inválido. Volta à BBR Pay e tenta novamente.");
    }
    delete req.session.oauthState;
    if (typeof req.query.code !== "string") return res.redirect("/?login=cancelled");

    const { tokens } = await google.getToken({
      code: req.query.code,
      redirect_uri: process.env.GOOGLE_CALLBACK_URL
    });
    if (!tokens.id_token) throw new Error("Google não devolveu um ID token.");
    const ticket = await google.verifyIdToken({
      idToken: tokens.id_token,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    const identity = ticket.getPayload();
    if (!identity?.sub || !identity.email || identity.email_verified !== true) {
      return res.status(403).send("A conta Google precisa de um endereço de email verificado.");
    }

    const client = await pool.connect();
    let account;
    try {
      await client.query("BEGIN");
      let found = await client.query(
        "SELECT id, google_sub, email, full_name, avatar_url FROM app_users WHERE google_sub = $1 FOR UPDATE",
        [identity.sub]
      );

      if (!found.rowCount) {
        found = await client.query(
          "SELECT id, google_sub, email, full_name, avatar_url FROM app_users WHERE lower(email) = lower($1) FOR UPDATE",
          [identity.email]
        );
        if (found.rowCount && found.rows[0].google_sub && found.rows[0].google_sub !== identity.sub) {
          throw new Error("Esta conta já está associada a outra identidade Google.");
        }
      }

      if (found.rowCount) {
        const existing = found.rows[0];
        const updated = await client.query(
          `UPDATE app_users
           SET google_sub = $1, email = lower($2), email_verified = true,
               full_name = $3, avatar_url = $4, last_login_at = now(), updated_at = now()
           WHERE id = $5
           RETURNING id, email, full_name, avatar_url`,
          [identity.sub, identity.email, identity.name || existing.full_name, identity.picture || existing.avatar_url, existing.id]
        );
        account = updated.rows[0];
      } else {
        const inserted = await client.query(
          `INSERT INTO app_users (google_sub, email, email_verified, full_name, avatar_url, last_login_at)
           VALUES ($1, lower($2), true, $3, $4, now())
           RETURNING id, email, full_name, avatar_url`,
          [identity.sub, identity.email, identity.name || null, identity.picture || null]
        );
        account = inserted.rows[0];
      }

      await client.query(
        `INSERT INTO profiles (id, full_name, email, role)
         VALUES ($1, $2, $3, 'buyer')
         ON CONFLICT (id) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           email = EXCLUDED.email,
           updated_at = now()`,
        [account.id, account.full_name, account.email]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const profileResult = await pool.query(
      "SELECT id, email, full_name, role FROM profiles WHERE id = $1",
      [account.id]
    );
    await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
    req.session.user = safeUser({ ...account, role: profileResult.rows[0].role });
    await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
    res.redirect("/");
  } catch (error) {
    console.error("Google OAuth callback failed:", error.message);
    res.redirect("/?login=error");
  }
});

app.get("/api/me", (req, res) => {
  if (!req.session?.user) return res.status(401).json({ ok: false, user: null });
  res.json({ ok: true, user: req.session.user });
});

app.post("/auth/logout", (req, res) => {
  if (!req.session) return res.status(204).end();
  req.session.destroy((error) => {
    if (error) return res.status(500).json({ ok: false, error: "Não foi possível terminar a sessão." });
    res.clearCookie("bbrpay.sid", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production"
    });
    res.json({ ok: true });
  });
});

app.use(express.static(PUBLIC_DIR, {
  index: "index.html",
  etag: true,
  maxAge: "1h",
  setHeaders(res, filePath) {
    if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
  }
}));

app.use((req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/api/") && !req.path.startsWith("/auth/")) {
    return res.sendFile(path.join(PUBLIC_DIR, "index.html"));
  }
  next();
});

app.use((error, _req, res, _next) => {
  console.error("BBR Pay request failed:", error.message);
  res.status(500).json({ ok: false, error: "Erro interno do servidor." });
});

async function start() {
  if (pool) {
    const schemaPath = path.join(__dirname, "db", "schema-auth.sql");
    const schema = fs.readFileSync(schemaPath, "utf8");
    await pool.query(schema);
    console.log("BBR Pay PostgreSQL auth schema ready.");
  }
  if (missing.length) console.warn("BBR Pay auth configuration missing:", missing.join(", "));
  app.listen(PORT, "0.0.0.0", () => console.log("BBR Pay auth migration server listening on", PORT));
}

start().catch((error) => {
  console.error("BBR Pay startup failed:", error.message);
  process.exit(1);
});

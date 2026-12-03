"use strict";

const { Client, Account, TablesDB, ID, Permission, Role } = require("node-appwrite");

const ENDPOINT = process.env.APPWRITE_ENDPOINT || "";
const PROJECT = process.env.APPWRITE_PROJECT_ID || "";
const DATABASE = process.env.APPWRITE_DATABASE_ID || "bbr-pay-db";
const API_KEY = process.env.APPWRITE_API_KEY || "";
const COOKIE = "bbr_pay_session";
const OAUTH_STATE_COOKIE = "bbr_pay_oauth_state";
const MAX_BODY = 32768;

function client(key) {
  if (!ENDPOINT || !PROJECT) throw new Error("Appwrite não configurado.");
  const value = new Client().setEndpoint(ENDPOINT).setProject(PROJECT);
  return key ? value.setKey(key) : value;
}
function readCookie(req) {
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i >= 0 && part.slice(0, i).trim() === COOKIE) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}
function cookie(secret, age) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return COOKIE + "=" + encodeURIComponent(secret || "") + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" + (age === undefined ? 2592000 : age) + secure;
}
function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  }, headers || {}));
  res.end(JSON.stringify(body));
}
function sameOrigin(req) {
  if (!req.headers.origin) return true;
  try { return new URL(req.headers.origin).host.toLowerCase() === String(req.headers.host || "").toLowerCase(); }
  catch { return false; }
}
async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error("Pedido demasiado grande.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}
async function profileFor(user) {
  if (!API_KEY) throw new Error("APPWRITE_API_KEY não configurada.");
  const db = new TablesDB(client(API_KEY));
  try {
    return await db.getRow({ databaseId: DATABASE, tableId: "profiles", rowId: user.$id });
  } catch (error) {
    if (Number(error && error.code) !== 404) throw error;
    return db.createRow({
      databaseId: DATABASE,
      tableId: "profiles",
      rowId: user.$id,
      data: {
        user_id: user.$id,
        full_name: user.name || String(user.email || "").split("@")[0],
        email: user.email || "",
        role: "buyer",
        status: "active",
        created_at: new Date().toISOString()
      },
      permissions: [Permission.read(Role.user(user.$id))]
    });
  }
}
async function sessionFor(email, password) {
  return new Account(client()).createEmailPasswordSession({ email, password });
}
async function current(req) {
  const secret = readCookie(req);
  if (!secret) return null;
  const user = await new Account(client().setSession(secret)).get();
  return { user, profile: await profileFor(user) };
}

module.exports = async function handleAppwriteAuth(req, res, url) {
  if (!url.pathname.startsWith("/api/auth/")) return false;
  if (!ENDPOINT || !PROJECT || !API_KEY) return send(res, 503, { ok: false, error: "Autenticação Appwrite não configurada no servidor." });
  if (req.method !== "GET" && !sameOrigin(req)) return send(res, 403, { ok: false, error: "Origem não autorizada." });

  if (url.pathname === "/api/auth/google/start" && req.method === "GET") {
    try {
      const state = require("node:crypto").randomBytes(32).toString("hex");
      const appUrl = String(process.env.APP_URL || "https://bbr-pay.onrender.com").replace(/\\/$/, "");
      const callback = appUrl + "/api/auth/google/callback";
      const account = new Account(client(API_KEY));
      const redirectUrl = await account.createOAuth2Token({
        provider: "google",
        success: callback,
        failure: callback,
        state
      });
      res.writeHead(302, {
        location: redirectUrl,
        "cache-control": "no-store",
        "set-cookie": OAUTH_STATE_COOKIE + "=" + encodeURIComponent(state) + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600"
      });
      return res.end();
    } catch (error) {
      const target = new URL("/", process.env.APP_URL || "https://bbr-pay.onrender.com");
      target.searchParams.set("oauth", "google_error");
      res.writeHead(302, { location: target.toString(), "cache-control": "no-store" });
      return res.end();
    }
  }

  if (url.pathname === "/api/auth/google/callback" && req.method === "GET") {
    const expected = readCookie({ headers: { cookie: req.headers.cookie } }).replace(/^$/, "");
    const stateCookie = String(req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(OAUTH_STATE_COOKIE + "="));
    const stateValue = stateCookie ? decodeURIComponent(stateCookie.slice(OAUTH_STATE_COOKIE.length + 1)) : "";
    const clearState = OAUTH_STATE_COOKIE + "=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";
    const target = new URL("/", process.env.APP_URL || "https://bbr-pay.onrender.com");
    try {
      const state = url.searchParams.get("state") || "";
      const userId = url.searchParams.get("userId") || "";
      const secret = url.searchParams.get("secret") || "";
      if (!stateValue || state !== stateValue || !userId || !secret || url.searchParams.has("error")) {
        target.searchParams.set("oauth", "google_error");
        res.writeHead(302, { location: target.toString(), "cache-control": "no-store", "set-cookie": clearState });
        return res.end();
      }
      const account = new Account(client(API_KEY));
      const session = await account.createSession({ userId, secret });
      const user = await new Account(client().setSession(session.secret)).get();
      await profileFor(user);
      target.searchParams.set("oauth", "google_success");
      res.writeHead(302, {
        location: target.toString(),
        "cache-control": "no-store",
        "set-cookie": [cookie(session.secret, 2592000), clearState]
      });
      return res.end();
    } catch (error) {
      target.searchParams.set("oauth", "google_error");
      res.writeHead(302, { location: target.toString(), "cache-control": "no-store", "set-cookie": clearState });
      return res.end();
    }
  }

  if (url.pathname === "/api/auth/register" && req.method === "POST") {
    try {
      const input = await body(req);
      const email = String(input.email || "").trim().toLowerCase();
      const password = String(input.password || "");
      const name = String(input.name || "").trim().slice(0, 120);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { ok: false, error: "Introduz um e-mail válido." });
      if (password.length < 8 || password.length > 128) return send(res, 400, { ok: false, error: "A palavra-passe deve ter entre 8 e 128 caracteres." });
      const user = await new Account(client()).create({ userId: ID.unique(), email, password, name });
      const session = await sessionFor(email, password);
      const profile = await profileFor(user);
      return send(res, 201, { ok: true, user: { id: user.$id, email: user.email, name: user.name }, profile }, { "set-cookie": cookie(session.secret) });
    } catch (error) {
      const code = Number(error && error.code) || 400;
      return send(res, code >= 500 ? 500 : code, { ok: false, error: code === 409 ? "Este e-mail já tem uma conta. Entra na tua conta." : (error.message || "Não foi possível criar a conta.") });
    }
  }

  if (url.pathname === "/api/auth/login" && req.method === "POST") {
    try {
      const input = await body(req);
      const email = String(input.email || "").trim().toLowerCase();
      const password = String(input.password || "");
      if (!email || !password) return send(res, 400, { ok: false, error: "Preenche o e-mail e a palavra-passe." });
      const session = await sessionFor(email, password);
      const user = await new Account(client().setSession(session.secret)).get();
      const profile = await profileFor(user);
      return send(res, 200, { ok: true, user: { id: user.$id, email: user.email, name: user.name }, profile }, { "set-cookie": cookie(session.secret) });
    } catch {
      return send(res, 401, { ok: false, error: "E-mail ou palavra-passe incorretos." });
    }
  }

  if (url.pathname === "/api/auth/me" && req.method === "GET") {
    try {
      const value = await current(req);
      if (!value) return send(res, 401, { ok: false, error: "Sessão não iniciada." });
      return send(res, 200, { ok: true, user: { id: value.user.$id, email: value.user.email, name: value.user.name }, profile: value.profile });
    } catch {
      return send(res, 401, { ok: false, error: "Sessão inválida ou expirada." }, { "set-cookie": cookie("", 0) });
    }
  }

  if (url.pathname === "/api/auth/logout" && req.method === "POST") {
    try {
      const secret = readCookie(req);
      if (secret) await new Account(client().setSession(secret)).deleteSession({ sessionId: "current" });
    } catch {}
    return send(res, 200, { ok: true }, { "set-cookie": cookie("", 0) });
  }

  return send(res, 405, { ok: false, error: "Método não permitido." });
};

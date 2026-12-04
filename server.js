"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { Client, Account, TablesDB, Query } = require("node-appwrite");
const handleAppwriteAuth = require("./appwrite-auth");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.resolve(__dirname, "public");
const RATIXPAY_WEBHOOK_SECRET = process.env.RATIXPAY_WEBHOOK_SECRET || "";
const MAX_WEBHOOK_BYTES = 256 * 1024;

// Fail fast if an inline browser script has a JavaScript syntax error.
function validateInlineScripts() {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)];
  scripts.forEach((match, index) => {
    new vm.Script(match[1], { filename: `public/index.html:inline-script-${index + 1}` });
  });
  console.log(`Validated ${scripts.length} inline browser script(s).`);
}
validateInlineScripts();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

function send(res, status, body, contentType = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "content-type": contentType,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), geolocation=(), microphone=(self)"
  });
  res.end(body);
}

function safeSecretMatch(received, expected) {
  if (typeof received !== "string" || !expected) return false;
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function receiveRatixPayWebhook(req, res) {
  if (!RATIXPAY_WEBHOOK_SECRET) {
    return send(res, 503, JSON.stringify({
      ok: false,
      error: "Webhook não configurado no servidor."
    }));
  }

  if (!safeSecretMatch(req.headers["x-webhook-secret"], RATIXPAY_WEBHOOK_SECRET)) {
    return send(res, 401, JSON.stringify({
      ok: false,
      error: "Secret do webhook inválido."
    }));
  }

  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return send(res, 415, JSON.stringify({
      ok: false,
      error: "Envie o evento em formato application/json."
    }));
  }

  let raw = "";
  let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_WEBHOOK_BYTES) {
        return send(res, 413, JSON.stringify({
          ok: false,
          error: "Payload do webhook excede o limite permitido."
        }));
      }
      raw += chunk.toString("utf8");
    }
  } catch {
    return send(res, 400, JSON.stringify({
      ok: false,
      error: "Não foi possível ler o payload do webhook."
    }));
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return send(res, 400, JSON.stringify({
      ok: false,
      error: "JSON do webhook inválido."
    }));
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return send(res, 400, JSON.stringify({
      ok: false,
      error: "O payload deve ser um objeto JSON."
    }));
  }

  const eventName = payload.event || payload.type || payload.event_type || payload.name;
  if (typeof eventName !== "string" || !eventName.trim()) {
    return send(res, 400, JSON.stringify({
      ok: false,
      error: "Evento sem nome. Inclua event, type ou event_type."
    }));
  }

  const eventId = payload.id || payload.event_id || payload.data?.id || null;
  // Do not log customer data, card data, tokens, or the raw payment payload.
  console.log("[RatixPay webhook received]", JSON.stringify({
    event: eventName.slice(0, 120),
    eventId: typeof eventId === "string" || typeof eventId === "number" ? String(eventId).slice(0, 120) : null,
    receivedAt: new Date().toISOString()
  }));

  return send(res, 202, JSON.stringify({
    ok: true,
    received: true,
    processed: false,
    message: "Evento recebido pelo BBR Pay. A confirmação automática de encomendas ainda não está ativada."
  }));
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    return send(res, 400, JSON.stringify({ ok: false, error: "Pedido inválido." }));
  }

  if (url.pathname.startsWith("/api/auth/")) {
    return handleAppwriteAuth(req, res, url);
  }

  if (url.pathname === "/api/admin/stats" && req.method === "GET") {
    try {
      const endpoint=process.env.APPWRITE_ENDPOINT, project=process.env.APPWRITE_PROJECT_ID, key=process.env.APPWRITE_API_KEY;
      if(!endpoint||!project||!key) return send(res,503,JSON.stringify({ok:false,error:"Appwrite não configurado."}));
      const cookies=String(req.headers.cookie||"").split(";").map(x=>x.trim());
      const token=cookies.find(x=>x.startsWith("bbr_pay_session="));
      if(!token) return send(res,401,JSON.stringify({ok:false,error:"Inicia sessão administrativa."}));
      const secret=decodeURIComponent(token.slice("bbr_pay_session=".length));
      const sessionClient=new Client().setEndpoint(endpoint).setProject(project).setSession(secret);
      const user=await new Account(sessionClient).get();
      const db=new TablesDB(new Client().setEndpoint(endpoint).setProject(project).setKey(key));
      const profile=await db.getRow({databaseId:process.env.APPWRITE_DATABASE_ID||"bbr-pay-db",tableId:"profiles",rowId:user.$id});
      if(profile.role!=="admin") return send(res,403,JSON.stringify({ok:false,error:"Acesso reservado à administração."}));
      const databaseId=process.env.APPWRITE_DATABASE_ID||"bbr-pay-db";
      const count=async(tableId,queries=[])=>{const x=await db.listRows({databaseId,tableId,queries:[...queries,Query.limit(1)]});return Number(x.total||0);};
      const [customers,sellers,orders,paid,pending,failed,refunded,approvedProducts,pendingProducts]=await Promise.all([
        count("profiles",[Query.equal("role",["buyer"])]),count("profiles",[Query.equal("role",["seller"])]),
        count("orders"),count("orders",[Query.equal("status",["paid"])]),count("orders",[Query.equal("status",["pending"])]),
        count("orders",[Query.equal("status",["failed"])]),count("orders",[Query.equal("status",["refunded"])]),
        count("products",[Query.equal("status",["approved"])]),count("products",[Query.equal("status",["pending"])])
      ]);
      return send(res,200,JSON.stringify({ok:true,total_customers:customers,total_sellers:sellers,total_orders:orders,paid_orders:paid,pending_orders:pending,failed_orders:failed,refunded_orders:refunded,approved_products:approvedProducts,pending_products:pendingProducts,paid_revenue:0,average_ticket:0,success_rate:orders?((paid/orders)*100).toFixed(1)+"%":"0%",sales_by_day:[],top_products:[]}));
    } catch(error) {
      console.error("[Appwrite admin stats]",error.message);
      return send(res,401,JSON.stringify({ok:false,error:"Sessão Appwrite inválida ou perfil administrativo indisponível."}));
    }
  }

  if (url.pathname === "/api/catalog" && req.method === "GET") {
    try {
      const endpoint = process.env.APPWRITE_ENDPOINT;
      const project = process.env.APPWRITE_PROJECT_ID;
      const key = process.env.APPWRITE_API_KEY;
      const database = process.env.APPWRITE_DATABASE_ID || "bbr-pay-db";
      if (!endpoint || !project || !key) {
        return send(res, 503, JSON.stringify({ ok: false, error: "Catálogo Appwrite não configurado." }));
      }
      const appwrite = new Client().setEndpoint(endpoint).setProject(project).setKey(key);
      const db = new TablesDB(appwrite);
      const result = await db.listRows({
        databaseId: database,
        tableId: "products",
        queries: [Query.equal("status", ["approved"]), Query.limit(100)]
      });
      const products = (result.rows || []).map(row => ({
        id: row.$id,
        title: row.title || "",
        description: row.description || "",
        product_type: row.product_type || "other",
        price_mzn: Number(row.price_mzn || 0),
        status: row.status,
        created_at: row.created_at || row.$createdAt,
        cover_url: null
      }));
      return send(res, 200, JSON.stringify({ ok: true, products }));
    } catch (error) {
      console.error("[Appwrite catalog]", error.message);
      return send(res, 502, JSON.stringify({ ok: false, error: "Não foi possível carregar o catálogo Appwrite." }));
    }
  }

  if (url.pathname === "/api/health") {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("allow", "GET, HEAD");
      return send(res, 405, JSON.stringify({ ok: false, error: "Método não permitido." }));
    }
    const payload = JSON.stringify({
      ok: true,
      app: "BBR Pay",
      status: "online",
      database: "supabase_data_appwrite_auth_migration",
      appwriteAuth: process.env.APPWRITE_ENDPOINT && process.env.APPWRITE_PROJECT_ID && process.env.APPWRITE_API_KEY ? "configured" : "not_configured",
      payments: "disabled_pending_integration",
      ratixpayWebhook: RATIXPAY_WEBHOOK_SECRET ? "configured_receiver_only" : "not_configured",
      timestamp: new Date().toISOString()
    });
    res.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-frame-options": "DENY",
      "permissions-policy": "camera=(), geolocation=(), microphone=(self)"
    });
    return res.end(req.method === "HEAD" ? undefined : payload);
  }

  if (url.pathname === "/api/webhooks/ratixpay") {
    if (req.method !== "POST") {
      res.setHeader("allow", "POST");
      return send(res, 405, JSON.stringify({ ok: false, error: "Método não permitido." }));
    }
    return receiveRatixPayWebhook(req, res);
  }

  if (url.pathname === "/api/webhooks/pagar" && req.method === "POST") {
    return send(res, 503, JSON.stringify({
      ok: false,
      error: "Pagamentos ainda não estão ativados. A integração será ligada após validação e testes do webhook."
    }));
  }

  if (url.pathname.startsWith("/api/")) {
    return send(res, 404, JSON.stringify({ ok: false, error: "Rota API não encontrada." }));
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("allow", "GET, HEAD");
    return send(res, 405, JSON.stringify({ ok: false, error: "Método não permitido." }));
  }

  let requested;
  try {
    requested = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  } catch {
    return send(res, 400, "Pedido inválido.", "text/plain; charset=utf-8");
  }

  const filePath = path.resolve(PUBLIC_DIR, "." + requested);
  const relative = path.relative(PUBLIC_DIR, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return send(res, 403, "Acesso negado.", "text/plain; charset=utf-8");
  }

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      return send(res, 404, "Página ou ficheiro não encontrado.", "text/plain; charset=utf-8");
    }
    fs.readFile(filePath, (readError, data) => {
      if (readError) {
        return send(res, 500, "Erro interno.", "text/plain; charset=utf-8");
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "content-type": MIME_TYPES[ext] || "application/octet-stream",
        "cache-control": ext === ".html" ? "no-cache" : "public, max-age=3600",
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
        "x-frame-options": "DENY",
        "permissions-policy": "camera=(), geolocation=(), microphone=(self)"
      });
      res.end(req.method === "HEAD" ? undefined : data);
    });
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`BBR Pay listening on port ${PORT}`);
});

server.on("error", (error) => {
  console.error("BBR Pay server error:", error.message);
  process.exitCode = 1;
});

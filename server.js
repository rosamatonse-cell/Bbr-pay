"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.resolve(__dirname, "public");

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

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    return send(res, 400, JSON.stringify({ ok: false, error: "Pedido inválido." }));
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
      database: "supabase_client",
      payments: "disabled_pending_integration",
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

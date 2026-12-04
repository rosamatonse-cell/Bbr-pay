"use strict";

const crypto = require("node:crypto");

const SERVER_INFO = {
  name: "bbr-pay-universal-mcp",
  title: "BBR Pay Universal MCP",
  version: "0.1.0"
};

function json(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(body));
}

function matchesSecret(received, expected) {
  if (typeof received !== "string" || !expected) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function readBody(req, maxBytes = 1024 * 1024) {
  let raw = "";
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Pedido demasiado grande.");
    raw += chunk.toString("utf8");
  }
  return JSON.parse(raw);
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function textResult(value, isError = false) {
  return {
    content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
    ...(isError ? { isError: true } : {})
  };
}

async function searchPublicProducts(args) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  if (!supabaseUrl || !supabaseKey) {
    throw new Error("Catálogo indisponível: configura SUPABASE_URL e SUPABASE_ANON_KEY no servidor.");
  }

  const limit = Math.max(1, Math.min(20, Number.isInteger(args.limit) ? args.limit : 10));
  const url = new URL("/rest/v1/products", supabaseUrl);
  url.searchParams.set("select", "id,title,slug,description,product_type,price_mzn,created_at");
  url.searchParams.set("status", "eq.approved");
  url.searchParams.set("order", "created_at.desc");
  url.searchParams.set("limit", String(limit));

  if (typeof args.query === "string" && args.query.trim()) {
    const safeQuery = args.query.trim().slice(0, 80).replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "*");
    if (safeQuery) url.searchParams.set("title", "ilike.*" + safeQuery + "*");
  }

  const allowedTypes = new Set(["ebook", "course", "template", "other"]);
  if (typeof args.category === "string" && allowedTypes.has(args.category)) {
    url.searchParams.set("product_type", "eq." + args.category);
  }

  const response = await fetch(url, {
    method: "GET",
    headers: {
      apikey: supabaseKey,
      authorization: "Bearer " + supabaseKey,
      accept: "application/json"
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    throw new Error("A consulta do catálogo falhou (HTTP " + response.status + ").");
  }
  const products = await response.json();
  return {
    count: products.length,
    products: products.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      description: p.description,
      category: p.product_type,
      price_mzn: p.price_mzn,
      created_at: p.created_at
    }))
  };
}

async function callTool(name, args) {
  if (name === "bbr_health") {
    return {
      app: "BBR Pay",
      status: "online",
      mcp: "online",
      marketplace: "active",
      payments: "disabled_pending_gateway_validation",
      availableTools: ["bbr_health", "bbr_search_public_products"],
      timestamp: new Date().toISOString()
    };
  }

  if (name === "bbr_search_public_products") {
    return await searchPublicProducts(args || {});
  }

  throw new Error("Ferramenta não encontrada ou não autorizada.");
}

const TOOLS = [
  {
    name: "bbr_health",
    title: "Estado do BBR Pay",
    description: "Consulta o estado operacional do BBR Pay e do servidor MCP. Apenas leitura.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "bbr_search_public_products",
    title: "Pesquisar produtos publicados",
    description: "Pesquisa produtos aprovados no catálogo público do BBR Pay. Apenas leitura; não acede a ficheiros privados nem a dados de clientes.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Texto a procurar no título do produto." },
        category: { type: "string", enum: ["ebook", "course", "template", "other"] },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 10 }
      },
      additionalProperties: false
    }
  }
];

async function handleMcpRequest(req, res) {
  if (req.method !== "POST") {
    res.setHeader("allow", "POST");
    return json(res, 405, { ok: false, error: "O endpoint MCP aceita POST nesta versão." });
  }

  const expected = process.env.BBR_MCP_API_KEY || "";
  if (!expected) {
    return json(res, 503, { ok: false, error: "MCP ainda não configurado. Define BBR_MCP_API_KEY no ambiente do servidor." });
  }

  const authorization = String(req.headers.authorization || "");
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!matchesSecret(token, expected)) {
    res.setHeader("www-authenticate", "Bearer");
    return json(res, 401, { ok: false, error: "Autenticação MCP necessária." });
  }

  let message;
  try {
    message = await readBody(req);
  } catch (error) {
    return json(res, 400, rpcError(null, -32700, error.message === "Pedido demasiado grande." ? error.message : "JSON inválido."));
  }

  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return json(res, 400, rpcError(message?.id, -32600, "Pedido JSON-RPC inválido."));
  }

  if (message.method === "notifications/initialized" || message.method === "notifications/cancelled") {
    res.writeHead(202, { "cache-control": "no-store" });
    return res.end();
  }

  if (message.method === "initialize") {
    const requested = message.params?.protocolVersion;
    const supported = ["2025-03-26", "2024-11-05"];
    const protocolVersion = supported.includes(requested) ? requested : "2025-03-26";
    return json(res, 200, rpcResult(message.id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } },
      serverInfo: SERVER_INFO,
      instructions: "BBR Pay MCP: ferramentas de consulta apenas. Operações de escrita, deploy e pagamentos não estão expostas nesta versão."
    }));
  }

  if (message.method === "ping") {
    return json(res, 200, rpcResult(message.id, {}));
  }

  if (message.method === "tools/list") {
    return json(res, 200, rpcResult(message.id, { tools: TOOLS }));
  }

  if (message.method === "tools/call") {
    const name = message.params?.name;
    const args = message.params?.arguments || {};
    try {
      const result = await callTool(name, args);
      return json(res, 200, rpcResult(message.id, textResult(result)));
    } catch (error) {
      return json(res, 200, rpcResult(message.id, textResult(error.message || "Falha ao executar ferramenta.", true)));
    }
  }

  if (message.method === "resources/list") {
    return json(res, 200, rpcResult(message.id, {
      resources: [{
        uri: "bbr://status",
        name: "Estado operacional do BBR Pay",
        description: "Resumo não sensível do estado do marketplace.",
        mimeType: "application/json"
      }]
    }));
  }

  if (message.method === "resources/read") {
    if (message.params?.uri !== "bbr://status") {
      return json(res, 200, rpcError(message.id, -32002, "Recurso não encontrado."));
    }
    const status = {
      app: "BBR Pay",
      marketplace: "active",
      payments: "disabled_pending_gateway_validation",
      mcpVersion: SERVER_INFO.version
    };
    return json(res, 200, rpcResult(message.id, {
      contents: [{ uri: "bbr://status", mimeType: "application/json", text: JSON.stringify(status) }]
    }));
  }

  return json(res, 200, rpcError(message.id, -32601, "Método MCP não suportado."));
}

module.exports = { handleMcpRequest };

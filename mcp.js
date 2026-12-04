"use strict";

const crypto = require("node:crypto");

const SERVER_INFO = { name: "bbr-pay-universal-mcp", title: "BBR Pay Universal MCP", version: "0.2.0" };
const API = "https://api.github.com";
const OWNER_REPO = (process.env.BBR_GITHUB_REPO || "rosamatonse-cell/Bbr-pay").split("/");
const OWNER = OWNER_REPO[0];
const REPO = OWNER_REPO[1];
const BRANCH_PREFIX = "ai-workspace/";

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(JSON.stringify(body));
}
function rpcError(id, code, message) { return { jsonrpc: "2.0", id: id ?? null, error: { code, message } }; }
function rpcResult(id, result) { return { jsonrpc: "2.0", id, result }; }
function textResult(value, isError = false) {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) };
}
function safeEqual(a, b) {
  if (!a || !b) return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
async function readBody(req, maxBytes = 2 * 1024 * 1024) {
  let raw = "", size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Pedido demasiado grande.");
    raw += chunk.toString("utf8");
  }
  return JSON.parse(raw);
}
function requireGitHub() {
  const token = process.env.BBR_GITHUB_TOKEN || "";
  if (!token) throw new Error("Integração GitHub não configurada: adiciona BBR_GITHUB_TOKEN no Render.");
  return token;
}
async function gh(method, path, body) {
  const token = requireGitHub();
  const response = await fetch(API + path, {
    method,
    headers: {
      "accept": "application/vnd.github+json",
      "authorization": "Bearer " + token,
      "x-github-api-version": "2022-11-28",
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000)
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw.slice(0, 500) }; }
  if (!response.ok) throw new Error("GitHub API " + response.status + ": " + (data.message || "pedido falhou"));
  return data;
}
function branchName(value) {
  const branch = String(value || "").trim();
  if (!branch.startsWith(BRANCH_PREFIX) || branch.length > 100 || !/^[a-zA-Z0-9._/-]+$/.test(branch)) {
    throw new Error("As alterações de IA devem usar uma branch com prefixo ai-workspace/.");
  }
  return branch;
}
function gitRef(value) {
  const ref = String(value || "main").trim();
  if (!ref || ref.length > 200 || ref.startsWith("-") || ref.includes("..") || ref.includes("@{") || [...ref].some(ch => " ~^:?*[]\\".includes(ch))) {
    throw new Error("Referência Git inválida.");
  }
  return ref;
}
function repoPath(value) {
  const p = String(value || "").replace(/^\/+/, "");
  if (!p || p.length > 240 || p.split("/").some(x => !x || x === "." || x === "..")) throw new Error("Caminho de ficheiro inválido.");
  return p;
}
function requiredString(value, name, max = 20000) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(name + " é obrigatório e deve ter até " + max + " caracteres.");
  return value;
}
const tools = [
  ["bbr_health","Consultar estado do BBR Pay",{}, "read"],
  ["bbr_search_public_products","Pesquisar produtos digitais aprovados",{query:"string",category:"string",limit:"integer"}, "read"],
  ["bbr_repo_info","Consultar informações do repositório",{}, "read"],
  ["bbr_list_branches","Listar branches",{}, "read"],
  ["bbr_create_branch","Criar branch de trabalho",{name:"string",from:"string"}, "write"],
  ["bbr_list_files","Listar ficheiros e pastas",{path:"string",branch:"string"}, "read"],
  ["bbr_read_file","Ler ficheiro do projeto",{path:"string",branch:"string"}, "read"],
  ["bbr_create_file","Criar ficheiro no projeto",{path:"string",content:"string",message:"string",branch:"string"}, "write"],
  ["bbr_update_file","Alterar ficheiro do projeto",{path:"string",content:"string",message:"string",branch:"string",sha:"string"}, "write"],
  ["bbr_delete_file","Eliminar ficheiro numa branch de trabalho",{path:"string",message:"string",branch:"string",sha:"string"}, "write"],
  ["bbr_list_commits","Consultar histórico de commits",{branch:"string",limit:"integer"}, "read"],
  ["bbr_create_pull_request","Criar pedido de integração para rever alterações",{title:"string",body:"string",head:"string",base:"string"}, "write"],
  ["bbr_list_pull_requests","Listar pedidos de integração",{state:"string"}, "read"],
  ["bbr_get_pull_request","Consultar pedido de integração",{number:"integer"}, "read"],
  ["bbr_merge_pull_request","Integrar alterações aprovadas",{number:"integer",method:"string"}, "write"],
  ["bbr_list_issues","Listar tarefas e problemas",{state:"string"}, "read"],
  ["bbr_create_issue","Criar tarefa de desenvolvimento",{title:"string",body:"string",labels:"array"}, "write"],
  ["bbr_comment_issue","Comentar numa tarefa",{number:"integer",body:"string"}, "write"],
  ["bbr_list_workflows","Listar automações de CI/CD",{ }, "read"],
  ["bbr_run_workflow","Executar workflow de testes/build",{workflow_id:"string",ref:"string",inputs:"object"}, "write"],
  ["bbr_list_workflow_runs","Consultar execuções de CI/CD",{limit:"integer"}, "read"],
  ["bbr_rerun_workflow","Reexecutar workflow falhado",{run_id:"integer"}, "write"],
  ["bbr_list_releases","Consultar versões publicadas",{}, "read"],
  ["bbr_create_release","Preparar release a partir de uma tag",{tag_name:"string",name:"string",body:"string",target_commitish:"string",draft:"boolean"}, "write"],
  ["bbr_list_tags","Listar tags de versões",{}, "read"],
  ["bbr_compare_branches","Comparar duas branches",{base:"string",head:"string"}, "read"],
  ["bbr_search_code","Pesquisar código no repositório",{query:"string"}, "read"],
  ["bbr_search_issues","Pesquisar tarefas e pedidos",{query:"string"}, "read"],
  ["bbr_create_directory","Criar pasta através de ficheiro README",{path:"string",branch:"string",message:"string"}, "write"],
  ["bbr_get_latest_commit","Consultar último commit",{branch:"string"}, "read"],
  ["bbr_get_file_history","Consultar histórico de um ficheiro",{path:"string",branch:"string"}, "read"],
  ["bbr_create_tag","Criar tag de versão numa branch de trabalho",{tag:"string",branch:"string",message:"string"}, "write"]
];
function schemaFor(fields) {
  const properties = {};
  for (const [key, type] of Object.entries(fields)) {
    properties[key] = type === "integer" ? { type: "integer" } :
      type === "array" ? { type: "array", items: { type: "string" } } :
      type === "object" ? { type: "object", additionalProperties: { type: "string" } } :
      type === "boolean" ? { type: "boolean" } : { type: "string" };
  }
  return { type: "object", properties, required: Object.keys(fields).filter(k => !["branch","path","sha","from","base","head","limit","state","inputs","labels","target_commitish","draft","method","ref"].includes(k)), additionalProperties: false };
}
const TOOLS = tools.map(([name, description, fields, access]) => ({
  name, description, inputSchema: schemaFor(fields),
  annotations: { readOnlyHint: access === "read", destructiveHint: ["bbr_delete_file","bbr_merge_pull_request"].includes(name), idempotentHint: false, openWorldHint: false }
}));
async function searchPublicProducts(args) {
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  if (!base || !key) throw new Error("Catálogo indisponível: configura SUPABASE_URL e SUPABASE_ANON_KEY.");
  const url = new URL("/rest/v1/products", base);
  url.searchParams.set("select", "id,title,slug,description,product_type,price_mzn,created_at");
  url.searchParams.set("status", "eq.approved");
  url.searchParams.set("order", "created_at.desc");
  url.searchParams.set("limit", String(Math.max(1, Math.min(20, Number(args.limit) || 10))));
  if (args.query) url.searchParams.set("title", "ilike.*" + String(args.query).slice(0,80).replace(/[^\p{L}\p{N}\s-]/gu,"") + "*");
  if (["ebook","course","template","other"].includes(args.category)) url.searchParams.set("product_type", "eq." + args.category);
  const response = await fetch(url, { headers: { apikey: key, authorization: "Bearer " + key }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("Consulta do catálogo falhou (HTTP " + response.status + ").");
  const products = await response.json();
  return { count: products.length, products };
}
async function callTool(name, a = {}) {
  if (name === "bbr_health") return { app:"BBR Pay", status:"online", mcp:"online", developmentTools:TOOLS.length, payments:"disabled_pending_gateway_validation", timestamp:new Date().toISOString() };
  if (name === "bbr_search_public_products") return searchPublicProducts(a);
  const root = "/repos/" + encodeURIComponent(OWNER) + "/" + encodeURIComponent(REPO);
  switch (name) {
    case "bbr_repo_info": return gh("GET", root);
    case "bbr_list_branches": return gh("GET", root + "/branches?per_page=100");
    case "bbr_create_branch": {
      const branch = branchName(BRANCH_PREFIX + String(a.name || "").replace(/^ai-workspace\//,"").replace(/[^a-zA-Z0-9._/-]/g,"-"));
      const base = String(a.from || "main");
      const ref = await gh("GET", root + "/git/ref/heads/" + encodeURIComponent(base));
      return gh("POST", root + "/git/refs", { ref:"refs/heads/" + branch, sha:ref.object.sha });
    }
    case "bbr_list_files": {
      const branch = gitRef(a.branch || "main");
      return gh("GET", root + "/contents/" + (a.path ? repoPath(a.path) : "") + "?ref=" + encodeURIComponent(branch));
    }
    case "bbr_read_file": {
      const branch = gitRef(a.branch || "main");
      const data = await gh("GET", root + "/contents/" + repoPath(a.path) + "?ref=" + encodeURIComponent(branch));
      if (data.encoding !== "base64" || !data.content) return data;
      return { path:data.path, sha:data.sha, content:Buffer.from(data.content.replace(/\n/g,""),"base64").toString("utf8") };
    }
    case "bbr_create_file":
    case "bbr_update_file": {
      const branch = branchName(a.branch);
      const path = repoPath(a.path);
      const body = { message:requiredString(a.message,"Mensagem",200), content:Buffer.from(requiredString(a.content,"Conteúdo",500000)).toString("base64"), branch };
      if (name === "bbr_update_file") {
        const existing = a.sha ? { sha:a.sha } : await gh("GET", root + "/contents/" + path + "?ref=" + encodeURIComponent(branch));
        body.sha = existing.sha;
      } else {
        try { await gh("GET", root + "/contents/" + path + "?ref=" + encodeURIComponent(branch)); throw new Error("O ficheiro já existe; usa bbr_update_file."); }
        catch (e) { if (!String(e.message).includes("GitHub API 404")) throw e; }
      }
      return gh("PUT", root + "/contents/" + path, body);
    }
    case "bbr_delete_file": {
      const branch = branchName(a.branch);
      return gh("DELETE", root + "/contents/" + repoPath(a.path), { message:requiredString(a.message,"Mensagem",200), sha:requiredString(a.sha,"SHA",100), branch });
    }
    case "bbr_list_commits": return gh("GET", root + "/commits?sha=" + encodeURIComponent(gitRef(a.branch || "main")) + "&per_page=" + Math.min(100,Math.max(1,Number(a.limit)||20)));
    case "bbr_create_pull_request": {
      const head = branchName(a.head);
      return gh("POST", root + "/pulls", { title:requiredString(a.title,"Título",200), body:String(a.body||""), head, base:String(a.base||"main") });
    }
    case "bbr_list_pull_requests": return gh("GET", root + "/pulls?state=" + (["open","closed","all"].includes(a.state)?a.state:"open") + "&per_page=100");
    case "bbr_get_pull_request": return gh("GET", root + "/pulls/" + Number(a.number));
    case "bbr_merge_pull_request": {
      if (process.env.BBR_MCP_ALLOW_MERGE !== "true") throw new Error("Integração automática bloqueada por segurança. Revê e integra o pull request no GitHub como proprietário.");
      return gh("PUT", root + "/pulls/" + Number(a.number) + "/merge", { merge_method:["merge","squash","rebase"].includes(a.method)?a.method:"squash" });
    }
    case "bbr_list_issues": return gh("GET", root + "/issues?state=" + (["open","closed","all"].includes(a.state)?a.state:"open") + "&per_page=100");
    case "bbr_create_issue": return gh("POST", root + "/issues", { title:requiredString(a.title,"Título",200), body:String(a.body||""), labels:Array.isArray(a.labels)?a.labels:[] });
    case "bbr_comment_issue": return gh("POST", root + "/issues/" + Number(a.number) + "/comments", { body:requiredString(a.body,"Comentário",5000) });
    case "bbr_list_workflows": return gh("GET", root + "/actions/workflows");
    case "bbr_run_workflow": return gh("POST", root + "/actions/workflows/" + encodeURIComponent(a.workflow_id) + "/dispatches", { ref:branchName(a.ref), inputs:a.inputs||{} });
    case "bbr_list_workflow_runs": return gh("GET", root + "/actions/runs?per_page=" + Math.min(100,Math.max(1,Number(a.limit)||20)));
    case "bbr_rerun_workflow": return gh("POST", root + "/actions/runs/" + Number(a.run_id) + "/rerun-failed-jobs");
    case "bbr_list_releases": return gh("GET", root + "/releases?per_page=100");
    case "bbr_create_release": return gh("POST", root + "/releases", { tag_name:requiredString(a.tag_name,"Tag",100), name:String(a.name||a.tag_name), body:String(a.body||""), target_commitish:branchName(a.target_commitish||"ai-workspace/release"), draft:a.draft!==false, prerelease:false });
    case "bbr_list_tags": return gh("GET", root + "/tags?per_page=100");
    case "bbr_compare_branches": return gh("GET", root + "/compare/" + encodeURIComponent(gitRef(a.base)) + "..." + encodeURIComponent(gitRef(a.head)));
    case "bbr_search_code": return gh("GET", "/search/code?q=" + encodeURIComponent(String(a.query||"") + " repo:" + OWNER + "/" + REPO));
    case "bbr_search_issues": return gh("GET", "/search/issues?q=" + encodeURIComponent(String(a.query||"") + " repo:" + OWNER + "/" + REPO));
    case "bbr_create_directory": {
      const branch = branchName(a.branch);
      const path = repoPath(a.path).replace(/\/$/,"") + "/README.md";
      return gh("PUT", root + "/contents/" + path, { message:String(a.message||"Create project directory"), content:Buffer.from("Directory managed through BBR Pay Universal MCP.\n").toString("base64"), branch });
    }
    case "bbr_get_latest_commit": return gh("GET", root + "/commits/" + encodeURIComponent(gitRef(a.branch || "main")));
    case "bbr_get_file_history": return gh("GET", root + "/commits?path=" + encodeURIComponent(repoPath(a.path)) + "&sha=" + encodeURIComponent(gitRef(a.branch || "main")) + "&per_page=30");
    case "bbr_create_tag": {
      const branch = branchName(a.branch);
      const ref = await gh("GET", root + "/git/ref/heads/" + encodeURIComponent(branch));
      const tag = String(a.tag||"").replace(/[^a-zA-Z0-9._-]/g,"");
      if (!tag) throw new Error("Tag inválida.");
      const obj = await gh("POST", root + "/git/tags", { tag, message:String(a.message||tag), object:ref.object.sha, type:"commit" });
      return gh("POST", root + "/git/refs", { ref:"refs/tags/" + tag, sha:obj.sha });
    }
    default: throw new Error("Ferramenta não encontrada.");
  }
}
async function handleMcpRequest(req, res) {
  if (req.method !== "POST") { res.setHeader("allow","POST"); return json(res,405,{ok:false,error:"Usa POST no endpoint MCP."}); }
  const origin = req.headers.origin;
  const allowed = (process.env.BBR_MCP_ALLOWED_ORIGINS || "").split(",").map(x=>x.trim()).filter(Boolean);
  if (origin && !allowed.includes(origin)) return json(res,403,{ok:false,error:"Origem não autorizada."});
  const master = process.env.BBR_MCP_API_KEY || "";
  const clientKeys = (()=>{ try{return JSON.parse(process.env.BBR_MCP_CLIENT_KEYS||"{}");}catch{return {};}})();
  const bearer = String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  const client = Object.entries(clientKeys).find(([_,entry])=>safeEqual(bearer,typeof entry==="string"?entry:entry.key));
  const authenticated = safeEqual(bearer,master) || !!client;
  if (!authenticated) { res.setHeader("www-authenticate","Bearer"); return json(res,401,{ok:false,error:"Token MCP inválido ou ausente."}); }
  let message;
  try { message = await readBody(req); } catch(e) { return json(res,400,rpcError(null,-32700,e.message)); }
  if (!message || message.jsonrpc!=="2.0" || typeof message.method!=="string") return json(res,400,rpcError(message?.id,-32600,"Pedido JSON-RPC inválido."));
  if (message.method==="notifications/initialized" || message.method==="notifications/cancelled") { res.writeHead(202); return res.end(); }
  if (message.method==="initialize") return json(res,200,rpcResult(message.id,{protocolVersion:"2025-03-26",capabilities:{tools:{listChanged:false},resources:{subscribe:false,listChanged:false}},serverInfo:SERVER_INFO,instructions:"BBR Pay Universal MCP: ferramentas de desenvolvimento GitHub, edição de ficheiros, branches, tarefas, pull requests e CI/CD. Alterações são feitas em branches ai-workspace/ e podem ser revistas por pull request."}));
  if (message.method==="ping") return json(res,200,rpcResult(message.id,{}));
  if (message.method==="tools/list") {
    const writeAllowed = safeEqual(bearer,master) || (client && (typeof client[1]==="object" ? (client[1].scopes||[]).includes("write") : false));
    const visible = TOOLS.filter(t=>!t.name.match(/^(bbr_create_|bbr_update_|bbr_delete_|bbr_merge_|bbr_comment_|bbr_run_|bbr_rerun_)/) || writeAllowed);
    return json(res,200,rpcResult(message.id,{tools:visible}));
  }
  if (message.method==="tools/call") {
    const name = message.params?.name;
    const descriptor = TOOLS.find(t=>t.name===name);
    if (!descriptor) return json(res,200,rpcResult(message.id,textResult("Ferramenta não encontrada.",true)));
    const isWrite = !descriptor.annotations.readOnlyHint;
    const writeAllowed = safeEqual(bearer,master) || (client && (typeof client[1]==="object" ? (client[1].scopes||[]).includes("write") : false));
    if (isWrite && !writeAllowed) return json(res,200,rpcResult(message.id,textResult("Este cliente só tem permissão de leitura. Concede o scope write para ativar alterações.",true)));
    try { return json(res,200,rpcResult(message.id,textResult(await callTool(name,message.params?.arguments||{})))); }
    catch(e) { return json(res,200,rpcResult(message.id,textResult(e.message||"Falha ao executar ferramenta.",true))); }
  }
  if (message.method==="resources/list") return json(res,200,rpcResult(message.id,{resources:[{uri:"bbr://status",name:"Estado do BBR Pay",mimeType:"application/json"}]}));
  if (message.method==="resources/read" && message.params?.uri==="bbr://status") return json(res,200,rpcResult(message.id,{contents:[{uri:"bbr://status",mimeType:"application/json",text:JSON.stringify({app:"BBR Pay",mcp:"0.2.0",developmentTools:TOOLS.length,repository:OWNER+"/"+REPO})}]}));
  return json(res,200,rpcError(message.id,-32601,"Método MCP não suportado."));
}
module.exports = { handleMcpRequest };

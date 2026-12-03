# BBR Pay — migração de autenticação (em desenvolvimento)

Esta branch prepara a substituição do Supabase Auth por autenticação Google no backend Node.js do Render.

## O que foi preparado
- `auth-server.js`: fluxo OAuth Google com validação de state e token, email Google verificado, sessão HTTP-only e logout.
- `db/schema-auth.sql`: tabelas `app_users` e `profiles`; todas as novas contas começam como `buyer`.
- `package.json`: dependências Express, PostgreSQL, sessões e Google OAuth.
- O esquema de autenticação é aplicado automaticamente no arranque, depois de `DATABASE_URL` estar configurada.

## Variáveis necessárias no serviço Render
- `DATABASE_URL`: ligar a base `bbr-pay-db` ao serviço web pelo painel Render usando a opção de adicionar variável a partir de uma base de dados. Não copiar credenciais para o GitHub nem para o chat.
- `SESSION_SECRET`: segredo aleatório longo (mínimo recomendado: 32 bytes).
- `GOOGLE_CLIENT_ID`: ID do cliente OAuth Web.
- `GOOGLE_CLIENT_SECRET`: segredo novo e rotacionado; não reutilizar o segredo que foi partilhado anteriormente.
- `GOOGLE_CALLBACK_URL`: `https://bbr-pay.onrender.com/auth/google/callback`.
- Opcional: `PGSSL=true` apenas se a ligação usada exigir SSL.

## Google Cloud
Adicionar aos URIs de redirecionamento autorizados do cliente OAuth:
`https://bbr-pay.onrender.com/auth/google/callback`

Manter a origem JavaScript autorizada:
`https://bbr-pay.onrender.com`

## Rotas preparadas
- `GET /auth/google`
- `GET /auth/google/callback`
- `GET /api/me`
- `POST /auth/logout`
- `GET /api/health`

## Importante antes de produção
O frontend atual e os módulos de marketplace ainda usam Supabase Database e Supabase Storage diretamente. A migração completa exige transportar, validar e testar produtos, perfis, candidaturas de vendedores, pedidos, entregas, afiliados, suporte, auditoria e ficheiros privados. Não remover a integração antiga nem mudar o serviço Render de `main` para esta branch até concluir essa migração e comparar os dados.

A base Render criada para desenvolvimento usa o plano Free e expira em 2027-01-02. Não guardar dados de produção nela; antes da data de expiração será necessário migrar para um plano persistente ou outro PostgreSQL com retenção adequada.

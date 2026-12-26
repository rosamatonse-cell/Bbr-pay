# Bbr Pay — Architecture (prototype)

## Decision summary

Continue the existing `rosamatonse-cell/Bbr-pay` application. Do not create a second product or replace the current stack.

- Web/PWA: existing Node.js HTTP server and responsive HTML/CSS/JS frontend.
- Backend: existing Node.js server; add narrowly scoped API handlers.
- Identity and database: existing Supabase Auth + PostgreSQL with Row Level Security.
- File delivery: preserve private Supabase Storage and signed-download authorization.
- Hosting: existing Render service; keep production deployment separate from prototype branch.
- Integrations: no live payment provider, wallet, card collection, payout, or funds custody in this prototype.
- Demo order engine: server-created simulated events, fixed test fixtures, explicit DEMO labels.

## Existing architecture to preserve

The repository README documents buyer/seller/admin/support roles, seller applications, product moderation, audit events, support tickets, private digital files and signed downloads. The server currently exposes health and MCP routes; payment confirmation is disabled. The RatixPay webhook receiver acknowledges receipt but does not process or confirm orders. Preserve those safety boundaries.

## Proposed logical modules

1. **Identity & roles** — Supabase Auth; role checks on the server and RLS. Public signup must never grant seller/admin/support roles.
2. **Marketplace** — approved products only; search/filter/sort; public product detail.
3. **Creator workspace** — seller application, product editor, upload status, moderation feedback.
4. **Affiliate demo** — affiliate product catalogue, referral token, click attribution and simulated commission calculations.
5. **Demo orders** — create pending demo order; server-only simulator changes it to demo_paid or demo_failed. The UI must not accept a payment credential or claim a real payment occurred.
6. **Demo delivery** — grant access to the demo product after a successful simulated order; keep existing private-file authorization rules.
7. **Support** — isolated support role and ticket permissions.
8. **Administration** — moderation, seller approvals, audit trail and demo reports; no real payout or wallet controls.

## Proposed demo-only data model

Additive tables are described in `replica/schema-demo.sql`. They are not applied to Supabase by this documentation. Before any migration, compare with the live schema and review RLS policies.

- `demo_orders`: buyer, product, amount in integer MZN, currency, status, idempotency key.
- `demo_referral_clicks`: affiliate, product, referral token, timestamp.
- `demo_commissions`: order, affiliate, commission amount and status.
- `demo_event_log`: immutable demo lifecycle events.

No table represents a real wallet, stored value, bank account, card, cash balance or withdrawable funds.

## API surface

| Method + path | Purpose | Caller | Notes |
|---|---|---|---|
| GET /api/products | Approved product catalogue | Public | Existing route may differ; inspect before adding |
| GET /api/products/:slug | Product detail | Public | Only approved products |
| POST /api/demo/orders | Create demo order | Authenticated buyer | Server computes price; idempotent |
| POST /api/demo/orders/:id/simulate | Simulate success/failure | Admin/test harness only | Disabled outside test environment |
| GET /api/demo/orders/:id | Read own demo order | Buyer / authorized seller | RLS + ownership checks |
| GET /api/demo/affiliates/summary | Demo affiliate metrics | Affiliate | Only own attribution |
| GET /api/demo/reports | Demo CSV/report data | Admin | Clearly marked simulated |
| POST /api/support/tickets | Create support ticket | Authenticated user | Existing workflow should be reused |

Route names are proposed. Check current handlers before implementing to avoid duplicate or conflicting routes.

## Order lifecycle

`created → pending_demo → demo_paid | demo_failed → demo_delivered`

- Never let browser input directly set a successful order state.
- Simulator is only available in a test environment and must be protected by an admin/test-only permission.
- Store amounts as integer minor units and currency separately.
- Use unique idempotency keys to prevent duplicate demo orders.
- A failed demo order must never create a delivery or commission.
- A successful demo order creates delivery and commission records in one database transaction.
- Every state transition writes a demo event with actor, timestamp and reason.
- Every screen and export displays “SIMULAÇÃO — SEM VALOR MONETÁRIO”.

## Security and privacy

- RLS on every user-owned row.
- Server-side authorization on every mutation; never rely on hidden UI controls.
- Admin role assignment remains a controlled owner operation.
- Do not put service-role keys or secrets in frontend bundles or Git.
- Validate upload MIME type, extension and size; keep files private.
- Use short-lived signed URLs only after ownership and delivery authorization.
- Rate-limit login, uploads, support and demo-order creation.
- Minimize personal data; never store card details or payment credentials.
- Keep audit events append-only for privileged actions.
- Use test fixtures only; no real customer or financial data in development.

## Build order

1. Verify current route map, SQL migrations and RLS; capture screenshots of existing states.
2. Add demo order tables in a separate, reviewed migration (not yet applied).
3. Implement buyer demo order flow and isolated simulator.
4. Implement affiliate demo attribution and commission display.
5. Complete seller product states and buyer library UX.
6. Add demo reports and admin visibility.
7. Run unit, integration, authorization and browser tests at mobile and desktop widths.
8. Do not deploy prototype branch to production or enable real payment processing.

## Open technical checks

- Confirm exact current table names and existing order/delivery triggers before writing migrations.
- Confirm whether email/phone confirmation is enabled in Supabase Auth.
- Confirm current routes in `public/index.html` and `public/admin.html`.
- Confirm Render environment and branch deployment settings without exposing secrets.

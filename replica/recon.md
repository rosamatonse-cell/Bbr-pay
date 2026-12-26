# Bbr Pay — Recon Map (RatixPay-inspired, clean-room)

**Project:** Bbr Pay  
**Reference product:** RatixPay (public pages only)  
**Target:** Responsive web/PWA first; Android packaging can follow after the web core is stable.  
**Audience:** Mozambique-based creators, sellers, affiliates, buyers and support/admin staff.  
**Core loop:** A creator submits a digital product → moderation approves it → buyer discovers it → buyer completes a clearly labelled DEMO checkout → demo delivery is recorded → seller and affiliate dashboards show the simulated sale and commission.

## Safety and scope boundary

This recon is for an independently branded software prototype. It does not copy RatixPay source code, private APIs, logos, illustrations, text, or assets. The first implementation uses simulated payment events and fictional MZN balances only. No real deposits, card collection, wallet custody, payouts, or live payment gateway will be enabled as part of this prototype. A real-money launch would require an eligible business operator, legal/compliance review, verified provider contracts, and separate authorization and testing.

## Sources

| Source | URL | What it establishes | Limit |
|---|---|---|---|
| RatixPay public overview / compliance | https://www.ratixpay.co.mz/compliance | Publicly described product registration, local payment methods, digital delivery and withdrawals | Marketing summary, not full logged-in UI |
| RatixPay affiliate area | https://www.ratixpay.co.mz/affiliates | Affiliate dashboard concepts: sales, commissions, clicks, referral programme and product catalogue | Public page; empty-state example |
| RatixPay terms | https://www.ratixpay.co.mz/termos | Creator, coproducer, affiliate and buyer roles; affiliate rules | Legal terms, not UI specification |
| RatixPay fees | https://www.ratixpay.co.mz/fees | Public fee model and fee calculation examples | Reference only; Bbr Pay must set its own model |
| RatixPay product tutorial | https://www.youtube.com/watch?v=gpmuXj3eN_k | Public walkthrough description for product creation, review, checkout and remarketing | Video not exhaustively inspected frame-by-frame |
| Bbr Pay current README | https://github.com/rosamatonse-cell/Bbr-pay/blob/main/README.md | Existing implementation, roles, moderation, support, private file delivery, Supabase and disabled payments | Project documentation; verify against live deployment |
| Bbr Pay current frontend | https://github.com/rosamatonse-cell/Bbr-pay/tree/main/public | Existing public frontend and admin interface | Needs screenshot/state review during design |

## Product scope

Build upon the existing Bbr Pay repository; do not create a duplicate project. Preserve the current Supabase-backed account roles, product moderation, support workflow, private digital-file storage and signed-download authorization. Improve and complete the marketplace experience around those foundations.

### Screen inventory

| ID | Screen | Route / entry | Purpose | Key components | States to validate |
|---|---|---|---|---|---|
| S01 | Public marketplace | / | Discover approved digital products | Header, search, categories, filters, product cards | Loading, empty, populated, search-no-results, mobile |
| S02 | Product detail | /product/:slug (proposed) | Explain product and start demo purchase | Cover, description, price, seller, CTA | Missing product, unavailable, populated |
| S03 | Sign up / sign in | Existing auth entry | Buyer account access | Phone/email as currently implemented, password, validation | Invalid, loading, success, locked |
| S04 | Buyer library | /library (proposed) | Access purchased/demo-delivered products | Purchase list, download links | Empty, pending, delivered, expired |
| S05 | Seller application | Existing seller application | Request seller role | Application form, status, admin feedback | Draft, submitted, approved, rejected, revision |
| S06 | Seller dashboard | /seller (proposed) | Manage seller activity | Summary, products, sales (demo), delivery status | Empty, populated, loading, error |
| S07 | Product editor | /seller/products/new (proposed) | Submit or edit digital product | Title, description, price, file upload, affiliate settings | Validation, upload, pending review, rejected |
| S08 | Product review status | Seller product detail | Show moderation outcome | Status, reviewer note, resubmit action | Pending, approved, changes requested, rejected |
| S09 | Affiliate discovery | /affiliates/catalog (proposed) | Browse eligible products | Search, product cards, commission terms | Empty, populated, no results |
| S10 | Affiliate dashboard | /affiliates | Track referrals and simulated commissions | Clicks, demo sales, commission ledger, referral link | Empty, populated, no referrals |
| S11 | Demo checkout | /checkout/:product (proposed) | Demonstrate checkout UX without collecting payment credentials | Order summary, buyer contact, DEMO payment selector | Validation, pending simulation, success, failure |
| S12 | Demo receipt / delivery | /orders/:id (proposed) | Confirm simulated order and delivery | Receipt, delivery state, library link | Pending, delivered, failed |
| S13 | Support centre | Existing support route | Submit and track support requests | Form, ticket list, status | Empty, submitted, updated |
| S14 | Admin overview | /admin | Platform operations overview | Metrics, moderation queue, users, audit events | Loading, empty, populated, error |
| S15 | Product moderation | Admin product queue | Approve/reject/request revision | Product preview, review note, actions | Pending, approved, rejected, revision |
| S16 | Seller approvals | Admin seller queue | Review seller applications | Applicant summary, decision note | Pending, approved, rejected |
| S17 | Support management | Admin/support route | Handle tickets with least privilege | Ticket list, details, status update | Empty, assigned, resolved |
| S18 | Demo finance/reporting | Admin reports (proposed) | Inspect simulated orders and commission calculations | Demo ledger, filters, CSV export | Empty, populated, reconciliation warning |

### User flows

**F01 — Buyer discovers and receives a digital product (demo)**  
S01 → S02 → S03 (if sign-in required) → S11 → S12 → S04.  
Edge cases: product removed, invalid contact, duplicate submit, simulated payment failure, delivery unavailable.

**F02 — Creator publishes a product**  
S03 → S05 → seller approval → S06 → S07 → S08 → S01.  
Edge cases: missing required fields, file too large, unsafe file type, moderation asks for changes.

**F03 — Affiliate promotes a product (demo)**  
S03 → S09 → product terms → affiliate link → S10.  
Edge cases: seller disables affiliation, invalid referral, self-referral, duplicate click, cancelled demo order.

**F04 — Admin moderates marketplace**  
S14 → S15 or S16 → decision with reason → audit record → seller sees status.  
Edge cases: concurrent moderation, missing reason, unauthorized role.

**F05 — Support resolves a ticket**  
S13 → support queue S17 → status update → buyer sees response.  
Support must not gain admin privileges or access unrelated financial/account data.

**F06 — Admin inspects demo reporting**  
S14 → S18 → filter by date/status → export demo CSV.  
All rows must be labelled simulated; no real-money balance or payout controls.

## Existing implementation confirmed from repository README

- Responsive Portuguese frontend and Supabase Auth.
- Roles: buyer, seller, admin and support.
- Seller applications and approval flow.
- Product submission and moderation with audit records.
- Private digital-file storage; signed downloads are authorized against paid-order state.
- Support tickets separated from admin functions.
- Payment creation and payment confirmation are currently disabled pending a verified gateway integration.
- A RatixPay webhook receiver currently acknowledges receipt but explicitly does not process/confirm orders.

## Components to specify

Navigation/header; product card; category/filter controls; status badge; form field; upload dropzone; price display; order summary; demo payment method selector; commission breakdown; data table; moderation panel; support ticket; toast/alert; empty state; skeleton/loading state; confirmation dialog.

## Inferred data model (confidence)

| Entity | Key fields / relations | Confidence |
|---|---|---|
| Profile | id, role, phone, display name | High (repo docs) |
| SellerApplication | id, user_id, status, review_note | High |
| Product | id, seller_id, title, description, price, status, file metadata | High |
| SupportTicket | id, user_id, status, subject, message | High |
| DemoOrder | id, buyer_id, product_id, status, amount_mzn, simulated_at | Proposed |
| DemoDelivery | id, order_id, product_id, status, download_count | Existing delivery concept; confirm schema |
| AffiliateApplication | id, affiliate_id, product_id, status | Proposed |
| ReferralClick | id, affiliate_id, product_id, click_id, created_at | Proposed |
| DemoCommission | id, order_id, affiliate_id, amount_mzn, status | Proposed |
| AuditEvent | actor_id, action, target_id, metadata | High (repo docs) |

## Out of scope / not cloned

- RatixPay brand, logos, exact copy, proprietary source, private endpoints, user data, partner agreements or internal systems.
- Real-money custody, deposits, payment processing, cards, withdrawals and payouts in this prototype.
- Any claim that M-Pesa, e-Mola, mKesh or card processing is live unless separately verified by an authorized provider integration.
- Financial, legal or regulatory authorization cannot be inferred from a working UI.

## Size estimate

**L** — Existing marketplace and moderation foundations reduce the work, but affiliate attribution, reliable order lifecycle, demo checkout and end-to-end delivery require careful testing.

## Next

Review the current database migrations and frontend states, then write architecture and design specifications. Keep all checkout and ledger events simulated until an eligible operator and authorized production integration are separately established.

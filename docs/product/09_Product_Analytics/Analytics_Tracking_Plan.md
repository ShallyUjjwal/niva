# Analytics Tracking Plan

**Owner:** Product analytics (proposed) · **Audience:** Product, engineering, privacy/security · **Status:** Proposed; instrumentation unverified/absent · **Version:** 1.0 / 2026-11-24

| Funnel stage | Event | Required properties (minimized) | KPI |
|---|---|---|---|
| Discover | EVT-MKT-01 `catalog_search` | anonymous/session ID, query category (avoid raw personal text), filters, result count, coverage state | ME-MKT-01 |
| Evaluate | EVT-MKT-02 `product_view` | product/listing ID, vendor ID, availability state, category | ME-MKT-01 |
| Cart | EVT-ORD-01 `cart_updated` | item count, catalog category, change type; no address | Funnel diagnostic |
| Checkout | EVT-ORD-02 `checkout_submitted` / `order_created` | order ID pseudonym, payment mode, totals bucket, fulfillment type, result/error code | ME-ORD-01/02 |
| Fulfillment | EVT-ORD-03 `order_status_changed` | order ID, from/to state, actor role, elapsed time | ME-ORD-02 / ME-OPS-01 |
| Vendor | EVT-VND-01 `listing_updated` / `order_responded` | vendor ID, listing/order ID, outcome, latency | ME-VND-01 |
| Finance | EVT-FIN-01 `payment_reconciled` / `refund_updated` | internal record IDs, amount/currency only in restricted finance system | ME-FIN-01 |

Before rollout choose a privacy-reviewed analytics store, consent basis, retention, access control, deletion, sampling and event QA. Never send tokens, emails, names, exact home addresses, private messages or image URLs/signatures to product analytics. Events are proposals and are not verified in current code.

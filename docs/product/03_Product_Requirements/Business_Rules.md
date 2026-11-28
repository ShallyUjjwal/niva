# Business Rules

**Owner:** Product + finance + operations (proposed) · **Audience:** Engineering, QA, operations · **Status:** Mixed code-backed rules and founder decisions · **Version:** 1.0 / 2026-11-24

| ID | Rule | Evidence / status |
|---|---|---|
| BRL-01 | Backend/database values govern price, stock, role, order ownership and payment status; never trust client totals or roles. | Implemented patterns; verify per endpoint |
| BRL-02 | Order creation validates current catalog rows and writes order snapshots transactionally; stable client reference supports retry behavior. | `backend/src/routes/orders.routes.js`; targeted tests exist |
| BRL-03 | Vendor may act only on its own listings/orders; admin actions require admin role and audit path. | Middleware/route checks; security tests exist |
| BRL-04 | A customer may cancel only in allowed order states; paid-order refund is a separate provider/finance action. | Order route explicitly separates refund |
| BRL-05 | Live online payment requires configured provider and is not enabled by the deployment defaults. | `backend/src/index.js`, `render.yaml`; DISABLED by default |
| BRL-06 | Payout states record operational accounting; the application does not transmit money to a vendor bank account. | `backend/src/services/finance.js`; manual operator work |
| BRL-07 | Delivery serviceability must use valid location records rather than arbitrary free-text claims where required by checkout. | Location/order code and E2E flow; verify all fulfillment modes |
| BRL-08 | Vendor commission policy, cancellation fees, return window, delivery promise, tax treatment and service refund policy are not approved here. | REQUIRES FOUNDER INPUT / external legal-finance validation |

Business rules must be versioned alongside policy changes and reflected in API validation, UI disclosure, tests, support scripts and analytics.

# Test Scenarios

**Owner:** QA lead (proposed) · **Audience:** QA, engineering, product · **Status:** Scenario inventory mapped to existing suites; results not assumed · **Version:** 1.0 / 2026-11-24

| QA ID | Scenario | Expected outcome | Existing evidence / status |
|---|---|---|---|
| QA-AUTH-01 | Signup/login, invalid credentials, refresh, logout/revocation, demoted role | Secure session and correct rejection | Auth security tests and `e2e/tests/auth.spec.mjs`; not rerun here |
| QA-MKT-01 | Search/filter/details, ambiguous product identity, empty/error catalog | Correct item or clear empty/error; no wrong vendor selection | Catalog identity tests and browser regression exist |
| QA-ORD-01 | Valid checkout, duplicate retry, invalid stock, competing final-unit order | One durable order; server totals; no oversell/partial writes | Checkout integrity/order tests exist |
| QA-ORD-02 | Vendor lifecycle, illegal transition, customer/vendor cross-access, cancellation | Allowed transition only; event persisted; ownership enforced | Orders/tracking tests and E2E script exist |
| QA-FIN-01 | Provider init, signature, replay, amount mismatch, partial/full refund, ledger reconciliation | Only provider-confirmed money state; idempotent replay; balanced records | Payment/finance tests exist; live provider UNVERIFIED |
| QA-SRV-01 | Concurrent booking for one slot; reschedule, cancel, review, complaint | Capacity and actor rules hold | Services tests exist |
| QA-GDN-01 | Add/water/journal, reload, cross-account access | Persisted and private | Future test; current My Garden local state fails persistence requirement |
| QA-COM-01 / QA-LEND-01 | Unauthorized post/message, duplicate interactions, request transitions | Ownership and count/state integrity | Community/lend tests exist |
| QA-OPS-01 | Backup, restore, migration drift, health and deploy rollback | Recoverable, diagnosable release | Utilities/config present; target environment unverified |
| QA-ADM-01 | Non-admin attempts admin mutation; authorized admin performs an auditable change | Deny unauthorized actor; persist actor/action audit record | Admin safety/audit tests exist; not rerun in this review |

Use disposable database guard and synthetic data. Capture browser trace only for test accounts, and avoid customer PII.

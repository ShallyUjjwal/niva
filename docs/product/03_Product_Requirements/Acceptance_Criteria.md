# Acceptance Criteria

**Owner:** Product + QA (proposed) · **Audience:** Engineering, QA, UAT participants · **Status:** Acceptance baseline · **Version:** 1.0 / 2026-11-24

| AC ID | Given / When / Then | Requirement / test |
|---|---|---|
| AC-AUTH-01 | Given valid credentials, when login succeeds, then a valid session is returned; when the current role/token version changes, protected access is denied. | FR-AUTH-01 / QA-AUTH-01 |
| AC-MKT-01 | Given catalogue data and filters, when a customer searches, then results are database-backed and product detail resolves to the correct listing/vendor; empty and failed states are distinguishable. | FR-MKT-01 / QA-MKT-01 |
| AC-ORD-01 | Given an authenticated customer, current available listings, valid quantities and valid delivery choice, when checkout is submitted once or retried with the same client reference, then the server creates/replays the order with authoritative totals and stock changes atomically. Invalid/stale stock creates no partial order. | FR-ORD-01 / QA-ORD-01 |
| AC-ORD-02 | Given an owned order and an allowed next status, when vendor/admin acts, then status and event persist; a customer can only take permitted cancellation action; invalid transitions are rejected. | FR-ORD-02 / QA-ORD-02 |
| AC-FIN-01 | Given a configured provider, a payment becomes paid only after signed webhook or server verification with matching amount/currency; duplicate webhook is harmless; refund and ledger remain reconcilable. | FR-PAY-01 / QA-FIN-01 |
| AC-VND-01 | Given a vendor JWT, when it edits another vendor’s listing/order, then access is denied without mutation. | FR-VND-01 / QA-VND-01 |
| AC-SRV-01 | Given a free service slot, when booking is submitted, then one booking and event persist; concurrent attempts cannot exceed capacity. | FR-SRV-01 / QA-SRV-01 |
| AC-GDN-01 | Given a signed-in user, when adding/watering/editing a plant journal, then data remains after reload and is inaccessible to other accounts. | FR-GDN-01 / future QA-GDN-01 |
| AC-COM-01 | Given an eligible post and user, when post/like/comment is submitted, then state persists and duplicate toggles do not inflate counts. | FR-COM-01 / QA-COM-01 |
| AC-LEND-01 | Given a listing and permitted requester/owner, when a request is accepted/declined/cancelled, then only an allowed actor transition is persisted and conversation access is participant-scoped. | FR-LEND-01 / QA-LEND-01 |
| AC-ADM-01 | Given a non-admin user, when an admin action is attempted, then it is denied without mutation; given an authorized admin, the action and actor are audited. | FR-OPS-01 / QA-ADM-01 |

ACs define proposed acceptance; the linked tests must be run in a disposable environment and reported separately from live provider acceptance.

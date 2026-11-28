# Functional Requirements Document (FRD)

**Owner:** Business analyst / product (proposed) · **Audience:** Engineering, QA, design · **Status:** Current behavior plus proposed acceptance baseline · **Version:** 1.0 / 2026-11-24

| ID | Functional requirement | Priority | Current implementation evidence | Acceptance reference |
|---|---|---|---|---|
| FR-AUTH-01 | Authenticate user and enforce current role/token revocation on protected APIs | Must | `/api/auth/*`; `middleware/auth.js` | AC-AUTH-01 |
| FR-MKT-01 | Return searchable/filterable catalogue and vendor listings | Must | `/api/plants`, `/api/vendors`, `/api/categories` | AC-MKT-01 |
| FR-ORD-01 | Validate and create an authenticated order from current database listings and server-calculated totals | Must | `POST /api/orders`, transaction and order snapshots | AC-ORD-01 |
| FR-ORD-02 | Enforce allowed lifecycle transitions, ownership, and record fulfillment events | Must | `PATCH /api/orders/:id/status` | AC-ORD-02 |
| FR-PAY-01 | Mark online payment paid only after provider verification; make webhook processing replay-safe | Must for paid launch | payments/webhooks service | AC-FIN-01; provider acceptance outstanding |
| FR-VND-01 | Restrict vendor inventory and order actions to the owning vendor | Must | `/api/my-plants`, `/api/vendors/me`, vendor order route | AC-VND-01 |
| FR-SRV-01 | Book an available vendor service/date/slot and enforce capacity | Should | `/api/services/bookings`, booking events | AC-SRV-01 |
| FR-GDN-01 | Persist each customer’s plant-care record, journal and actions | Must before care claim | Not implemented as a customer account API; current frontend is local state | AC-GDN-01 (future) |
| FR-COM-01 | Persist community post, like and comment with authorization | Could | `/api/community` | AC-COM-01 |
| FR-LEND-01 | Persist exchange listing, request, decision and private conversation | Could | `/api/lend` and Socket.IO | AC-LEND-01 |
| FR-OPS-01 | Support an auditable admin decision and account-scoped user data handling | Must | admin routes/audit; privacy workflow incomplete | AC-ADM-01 |

## Validation rules

All write operations must validate body shape, IDs, allowed state transitions and ownership server-side. UI validation is for usability only. For monetary, catalog, role, availability and user identity values, the server/database are authoritative. Detailed rules: [Business Rules](Business_Rules.md), [API Contracts](../04_Technical_Documentation/API_Requirements_and_Contracts.md).

The FRD distinguishes implemented route behavior from production readiness. A route without provider credentials, real records, integration evidence, or complete customer flow remains partial/unverified.

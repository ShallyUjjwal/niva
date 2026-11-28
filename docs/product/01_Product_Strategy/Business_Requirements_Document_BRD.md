# Business Requirements Document (BRD)

**Owner:** Product / business analyst (proposed) · **Audience:** Founder, operations, engineering, QA · **Status:** Draft for founder review · **Version:** 1.0 / 2026-11-24

## Business context and problem

NIVA intends to help customers discover local plant supply and help nurseries transact online. The repository demonstrates implementation of this marketplace thesis; it does not demonstrate market demand, unit economics, signed vendor participation, or customer outcomes. These remain **REQUIRES EXTERNAL VALIDATION**.

## Business requirements

| ID | Requirement | Priority | Current state | Measure |
|---|---|---|---|---|
| BR-01 | Customers can find available catalogue items and eligible local vendors | Must | PARTIALLY IMPLEMENTED | Search-to-product and coverage success |
| BR-02 | Customers can submit an order with server-calculated totals and persisted lifecycle | Must | IMPLEMENTED in code; target environment UNVERIFIED | Valid order completion and exception rates |
| BR-03 | Vendors can manage listings and fulfill orders within their authorization | Must | PARTIALLY IMPLEMENTED | Vendor task success; stock discrepancy rate |
| BR-04 | Admins can safely govern vendors, users, listings and marketplace operations | Must | PARTIALLY IMPLEMENTED | Review SLA, audited action completeness |
| BR-05 | Customer and vendor money states are auditable and reconcilable | Must for paid launch | PARTIALLY IMPLEMENTED; provider and payouts external | Reconciliation variance; refund SLA |
| BR-06 | Customer data persists and is isolated by account | Must | PARTIALLY IMPLEMENTED; My Garden gap | Cross-account privacy checks; persistence rate |
| BR-07 | Support, recovery, storage, backup and incident procedures exist before public launch | Must | PARTIALLY IMPLEMENTED / UNVERIFIED | Recovery drill and operational acceptance |

## Constraints and assumptions

The current stack is React 19/Vite, Express 5, PostgreSQL, JWT, local/S3 storage adapters, and provider-specific payment/email/image-generation adapters. Geographic serviceability, vendor commission, delivery SLAs, cancellation terms, business registration, consumer terms, and launch budget require founder or external validation.

## Approval and change control

This BRD is a proposed baseline, not an approved commercial policy. Founder approval is required for geography, service promise, fees, privacy/retention policy, support model, and launch cohort. Technical details trace to [FRD](../03_Product_Requirements/Functional_Requirements_Document_FRD.md) and [TRD](../04_Technical_Documentation/Technical_Requirements_Document_TRD.md).

# Acceptance Criteria — NIVA

**Owner:** Product + QA (proposed) · **Audience:** Engineering, QA, design, UAT participants · **Status:** Testable acceptance baseline; execution evidence tracked separately · **Version:** 1.1 / 2026-12-10

Acceptance criteria define the expected behaviour for a story. They are not proof that the behaviour is implemented or has passed testing. Execute the linked QA tests in a controlled environment and record actual results separately.

| AC ID | Given / When / Then | Requirement / test |
|---|---|---|
| AC-MKT-01 | **Given** catalogue items and vendor records exist, **when** a customer searches or applies a supported filter, **then** results must come from the current catalogue data, each result must resolve to its correct product/vendor detail, and empty, loading, and failure states must be distinguishable. | FR-MKT-01 / QA-MKT-01 |
| AC-MKT-02 | **Given** a customer has selected or entered a delivery location and vendor service-area information is available, **when** matching vendors are shown, **then** the experience must distinguish vendors that serve the location from vendors whose coverage is unknown or does not include it. It must not imply delivery eligibility when coverage has not been confirmed. | Proposed product requirement / QA-MKT-02 |
| AC-MKT-03 | **Given** no vendor is confirmed to deliver to the customer's location, **when** the customer views discovery results, **then** the experience may show nearby vendors as contact options only if their location is known, and it must clearly state that delivery is not confirmed. It must not present those vendors as serviceable checkout options. | Proposed product requirement / QA-MKT-03 |
| AC-AUTH-01 | **Given** valid credentials, **when** login succeeds, **then** a valid session is returned. **Given** an invalid credential or revoked/expired session, **when** a protected action is attempted, **then** access is denied without exposing protected account data. | FR-AUTH-01 / QA-AUTH-01 |
| AC-ORD-01 | **Given** an authenticated customer, current available listings, valid quantities, and a supported delivery/payment choice, **when** checkout is submitted once or retried with the same idempotency/client reference, **then** the server must use authoritative prices and totals and create or replay one order without duplicate stock deduction. **If** stock or validation is stale/invalid, **then** no partial order is created and the customer receives an actionable error. | FR-ORD-01 / QA-ORD-01 |
| AC-ORD-02 | **Given** an order and an actor authorised to perform the next transition, **when** a valid status change is submitted, **then** the new status and its event persist and are visible to the permitted customer/vendor. **When** an invalid transition or unauthorised action is attempted, **then** it is rejected without mutation. | FR-ORD-02 / QA-ORD-02 |
| AC-VND-01 | **Given** a vendor is authenticated, **when** that vendor creates or edits a listing or order within their ownership, **then** the permitted change is persisted. **When** the vendor attempts to access or mutate another vendor's resources, **then** the request is denied without mutation. | FR-VND-01 / QA-VND-01 |
| AC-FIN-01 | **Given** an order paid through a configured payment provider, **when** payment confirmation is received, **then** an order may be marked paid only after trusted server-side verification (including matching amount and currency); duplicate notifications must not duplicate financial entries. COD orders must remain identified as COD/unpaid until the actual collection process is recorded. Refunds, commissions, and payout records must be separately traceable. | FR-PAY-01 / QA-FIN-01 |
| AC-ADM-01 | **Given** a non-admin user, **when** an administrative action is attempted, **then** it is denied without mutation. **Given** an authorised admin, **when** a sensitive action is completed, **then** the action and acting identity are recorded in the audit trail. | FR-OPS-01 / QA-ADM-01 |
| AC-SRV-01 | **Given** a service slot has available capacity, **when** a valid booking is submitted, **then** one booking is created and capacity is not exceeded. Concurrent attempts for the final available capacity must not overbook the slot. | FR-SRV-01 / QA-SRV-01 |
| AC-GDN-01 | **Given** a signed-in user, **when** they add, edit, or record care for a plant, **then** the data remains available after reload and a later session, and another account cannot read or modify it. | FR-GDN-01 / future QA-GDN-01 |
| AC-COM-01 | **Given** an eligible user and post, **when** a post, like, or comment is submitted, **then** the action is authorised and persisted, and repeated requests do not inflate counts or create unintended duplicates. | FR-COM-01 / QA-COM-01 |
| AC-LEND-01 | **Given** a lending listing and permitted owner/requester, **when** a request is accepted, declined, or cancelled, **then** only an allowed actor and state transition can be persisted, and conversation access is limited to participants. | FR-LEND-01 / QA-LEND-01 |

## Acceptance and verification rules

- A passing unit test alone does not establish that the full customer journey works.
- Verify critical journeys end to end, including negative cases, permission boundaries, retries, and persistence after reload.
- For vendor coverage and nearby fallback (AC-MKT-02/03), test known coverage, unknown coverage, out-of-area vendors, and no matching vendors.
- For checkout, distinguish COD from online payment. Do not label COD as paid or imply that a payment gateway is live without provider verification.
- For fulfilment, compare displayed order states with the actual vendor/delivery process during a controlled pilot.
- Record each test as Pass, Fail, Blocked, or Not Run, with environment, test data, evidence, and defect reference.

**Evidence limitation:** This document defines expected behaviour. It does not claim that any listed acceptance criterion has passed. The feature register and QA evidence must be used to report implementation and verification status.

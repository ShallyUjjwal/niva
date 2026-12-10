# User Stories — NIVA

**Owner:** Product (proposed) · **Audience:** Product, design, engineering, QA · **Status:** Product backlog baseline; not a Jira import · **Version:** 1.1 / 2026-12-10

## Purpose

These stories translate the Urban Plant Buyer journey and other identified user needs into outcomes that can be discussed, prioritised, designed, and tested. Priorities and implementation states are planning labels; they do not prove customer demand or production readiness.

**Story format:** As a [user], I want [capability], so that [benefit].

## Customer discovery and purchase

| ID | User story | Priority | Current implementation state | Acceptance criteria |
|---|---|---|---|---|
| US-MKT-01 | As a plant buyer, I want to search and browse relevant plants and vendors, so that I can find options without checking multiple sources. | Must | Partially implemented; relevance and data freshness require verification. | AC-MKT-01 |
| US-MKT-02 | As a plant buyer, I want to understand whether a vendor serves my location, so that I do not waste time evaluating an option I cannot order from. | Must | Not verified end to end; treat as a product requirement to validate. | AC-MKT-02 |
| US-MKT-03 | As a plant buyer, when no vendor delivers to my location, I want to see nearby vendors I can contact, so that I still have a useful next step. | Should | Proposed; not confirmed as implemented. | AC-MKT-03 |
| US-AUTH-01 | As a customer, I want to create an account and sign in securely, so that I can access my orders and account information. | Must | Partially implemented; verify end-to-end and account-scoped access. | AC-AUTH-01 |
| US-ORD-01 | As a customer, I want to review a clear order total and submit an order safely, so that I can purchase without accidental duplicate orders. | Must | Partially implemented; verify checkout and retry behaviour. | AC-ORD-01 |
| US-ORD-02 | As a customer, I want to see meaningful order progress, so that I know whether my order is confirmed and what happens next. | Must | Partially implemented; real-world fulfilment accuracy requires pilot verification. | AC-ORD-02 |

## Vendor and operational needs

| ID | User story | Priority | Current implementation state | Acceptance criteria |
|---|---|---|---|---|
| US-VND-01 | As a nursery vendor, I want to manage my own product listings and stock, so that customers see relevant catalogue information. | Must | Partially implemented; verify ownership and stock accuracy. | AC-VND-01 |
| US-FIN-01 | As an administrator, I want to reconcile order, payment, commission, refund, and payout records, so that financial states can be reviewed and audited. | Must | Partially implemented; COD is current, and ledger records do not prove automated bank payouts. | AC-FIN-01 |
| US-ADM-01 | As an administrator, I want sensitive administrative actions to be restricted and recorded, so that platform operations remain accountable. | Must | Verify against role enforcement and audit evidence. | AC-ADM-01 |

## Post-purchase and community needs

| ID | User story | Priority | Current implementation state | Acceptance criteria |
|---|---|---|---|---|
| US-SRV-01 | As a customer, I want to request an available gardening service slot, so that I can arrange help when I need it. | Should | Partially implemented; verify availability and booking lifecycle. | AC-SRV-01 |
| US-GDN-01 | As a gardener, I want my plants and care history to persist across sessions, so that I can use the garden experience over time. | Must before a care feature launch | Not implemented end to end; current My Garden persistence is not verified. | AC-GDN-01 |
| US-COM-01 | As a community member, I want to share and interact with gardening posts, so that I can exchange useful ideas with others. | Could | Partially implemented; some actions may be local/demo. | AC-COM-01 |
| US-LEND-01 | As a neighbour, I want to list an item for lending and coordinate requests safely, so that local members can arrange a temporary exchange. | Could | Partially implemented; safe, completed exchanges are not verified. | AC-LEND-01 |

## Prioritisation notes

- The first priority is a dependable customer path: relevant discovery, delivery clarity, secure account access, checkout, and understandable order progress.
- US-MKT-02 and US-MKT-03 are product opportunities arising from the discovery journey. They must not be described as completed features until implementation and end-to-end behaviour are verified.
- Vendor operations and financial reconciliation are necessary to support trustworthy fulfilment.
- Garden continuity, community, and lending/borrowing should not distract from the core purchase journey until their user value and operational requirements are validated.

## Definition of a useful story

A story is ready for delivery discussion when it has:
1. A clearly identified user and user outcome.
2. A defined scope and relevant business rules.
3. Testable acceptance criteria, including important error or empty states.
4. Dependencies and unresolved decisions recorded.
5. A traceable QA test or a plan to create one.

**Evidence limitation:** These stories are product requirements and hypotheses. They are not customer quotes, evidence of validated demand, sprint commitments, or proof that the stated capability works in production.

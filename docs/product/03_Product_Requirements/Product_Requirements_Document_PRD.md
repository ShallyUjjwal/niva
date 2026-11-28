# Product Requirements Document (PRD)

**Owner:** Product manager (proposed) · **Audience:** Engineering, design, QA, operations, leadership · **Status:** Baseline for review; launch scope unapproved · **Version:** 1.0 / 2026-11-24

## Problem and outcome

NIVA aims to make local plant discovery and purchase workable for customers while enabling nurseries to operate a storefront and fulfill orders. Business objectives BO-01..BO-04 are defined in [Product Strategy](../01_Product_Strategy/Product_Vision_and_Strategy.md). Market demand, vendor willingness, launch geography and unit economics remain unvalidated.

## Product requirements and scope

| Feature | Requirement intent | Current status | MVP decision |
|---|---|---|---|
| F-AUTH-01 | Create, restore, manage and safely revoke a customer/vendor/admin session | PARTIALLY IMPLEMENTED; email provider unverified | Must; verify delivery before required email gate |
| F-MKT-01 | Discover catalogue products/vendors using real available data | PARTIALLY IMPLEMENTED | Must; validate coverage and stock freshness |
| F-ORD-01 | Create customer orders with server-authoritative prices and persisted records | PARTIALLY IMPLEMENTED | Must; COD pilot only until payment acceptance |
| F-ORD-02 | Vendor and customer see valid fulfillment lifecycle | PARTIALLY IMPLEMENTED | Must; match operational reality |
| F-VND-01 | Vendor onboarding, listing/inventory and order workflows | PARTIALLY IMPLEMENTED | Must; bounded vendor cohort |
| F-FIN-01 | Record commission, refund adjustments and payout state | PARTIALLY IMPLEMENTED; manual payouts | Must for paid launch; reconcile before scale |
| F-SRV-01 | Discover and book vendor garden services | PARTIALLY IMPLEMENTED | Optional for initial pilot until provider ops ready |
| F-GDN-01 | Persistent plant care and garden history | PARTIALLY IMPLEMENTED; My Garden MOCKED / DEMO | Defer care promises until persistence |
| F-COM-01 / F-LEND-01 | Community content and neighbor exchange | PARTIALLY IMPLEMENTED | Not required for commerce MVP; safety review first |
| F-AI-01 | Generate and privately retain garden visualization | PARTIALLY IMPLEMENTED; provider UNVERIFIED | Optional, gated, no launch dependency |
| F-ADM-01 / F-OPS-01 | Govern marketplace and run support, recovery and launch operations | PARTIALLY IMPLEMENTED | Must before public access |

## Core functional requirements

Customers can browse without an account, but order placement is authenticated. The server validates catalog identity, quantity, availability, location/fulfillment, and totals; a successful request creates durable order and item snapshots and can be retried idempotently via client reference. COD remains independent. Payment is not considered paid based on browser assertion. Vendors may change only their own listings and orders; admins use protected operations. See [FRD](Functional_Requirements_Document_FRD.md) and [Business Rules](Business_Rules.md).

## Acceptance and quality

Acceptance is defined by AC-AUTH/AC-MKT/AC-ORD/AC-VND/AC-FIN in [Acceptance Criteria](Acceptance_Criteria.md), test references in [Test Scenarios](../07_UX_and_Quality/Test_Scenarios.md), and NFR-SEC/NFR-DATA/NFR-OPS in [NFR](../04_Technical_Documentation/Non_Functional_Requirements_NFR.md). No performance target or conversion target is declared as measured fact.

## Dependencies and open decisions

Launch depends on founder approval of geography, vendor terms, fulfillment policy, cancellation/refund and support ownership; external validation of payment, email, storage, privacy/legal and backup processes; and persisted My Garden data before making account-level care promises. See [Open Questions](../11_Traceability_and_Appendix/Risks_and_Open_Questions.md).

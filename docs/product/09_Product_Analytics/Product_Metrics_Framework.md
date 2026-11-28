# Product Metrics Framework

**Owner:** Product analytics (proposed) · **Audience:** Founder, product, engineering, operations · **Status:** Proposed instrumentation; baseline absent · **Version:** 1.0 / 2026-11-24

## Measurement principles

Measure customer/vendor outcomes and operational quality, not feature clicks alone. Use explicit denominators, cohorts, geography, payment method and time windows. Separate test/demo accounts and seeded records. Do not collect credentials, payment details, raw private messages, uploaded room images or precise location in analytics. Apply consent and retention rules before client tracking.

## Metric tree

**North Star candidate:** Completed local plant orders with acceptable quality and support outcome (ME-NS-01). Drivers: serviceable discovery (ME-MKT-01), checkout completion and vendor acceptance (ME-ORD-01), fulfillment completion/cancellation (ME-OPS-01), active vendor supply (ME-VND-01), repeat customer cohort (ME-RET-01). Guardrails: refund/chargeback, stock discrepancy, support burden, privacy/security incidents, and vendor payout variance.

## Status and ownership

No production analytics pipeline, event schema or baseline was verified in the current source. The plans below specify proposed events and definitions; assign data owner and storage/consent method before implementation. Initial targets are not defined because there is no observed baseline.

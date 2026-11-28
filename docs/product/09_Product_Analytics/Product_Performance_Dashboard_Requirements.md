# Product Performance Dashboard Requirements

**Owner:** Product analytics / operations (proposed) · **Audience:** Founder, product, finance, vendor ops · **Status:** Requirements only; no dashboard verified · **Version:** 1.0 / 2026-11-24

## Views

| View | Required indicators | Refresh / access |
|---|---|---|
| Marketplace health | Eligible searches, serviceable result rate, orders submitted/accepted/completed, cancellation, stock mismatch | Daily; product + operations |
| Vendor health | Approved/active vendors, active listing freshness, order response and completion | Daily/weekly; vendor ops, privacy scoped |
| Money and reconciliation | Payment status by provider/method, refunds, commission, vendor payable, payout state, discrepancy queue | Daily; restricted finance/admin |
| Service operations | Booking requested/accepted/completed/cancelled, slot conflict, provider complaint | Weekly; service ops |
| Reliability and safety | API errors/latency, health, email/storage/provider failures, auth abuse, incidents, backup result | Real time/daily; engineering/ops restricted |
| Retention and research | Matured customer/vendor cohorts, support themes and validated research findings | Monthly; product/leadership |

Every chart must show metric definition, time zone, cohort, filter, data freshness, denominator, test/demo exclusion and known missing instrumentation. Never expose personal customer details in a leadership dashboard. Data source and dashboard tooling require a product/engineering decision.

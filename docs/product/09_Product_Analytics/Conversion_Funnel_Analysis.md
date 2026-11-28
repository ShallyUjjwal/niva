# Conversion Funnel Analysis

**Owner:** Product analytics (proposed) · **Audience:** Product, growth, operations · **Status:** Analysis plan; no observed funnel values · **Version:** 1.0 / 2026-11-24

## Funnel

Eligible catalog search → valid product detail → cart add → checkout started → authenticated checkout submit → persisted order → vendor accepted → fulfilled/completed. Report each step with a stable user/session cohort and a clear eligibility denominator. Segment new/returning, geography, category, vendor, device and payment method only where sample size and privacy allow.

## Diagnostic cuts

Break down exits by no results, unsupported location, stale inventory, login interruption, checkout validation, stock conflict, payment disabled/provider failure, vendor decline, cancellation and support issue. Pair quantitative drop-off with moderated usability research. Do not assume a low step rate is a UI problem until supply and serviceability are checked.

## Guardrails

Monitor cancellation, stock discrepancy, refund/chargeback, vendor workload, support contacts, access/privacy incidents and order contribution. No current funnel instrumentation or conversion rate was verified; define baseline collection window before setting targets.

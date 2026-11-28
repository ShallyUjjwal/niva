# KPI Definitions

**Owner:** Product analytics / operations (proposed) · **Audience:** Leadership and teams · **Status:** Definitions proposed; no actuals or targets · **Version:** 1.0 / 2026-11-24

| ID / KPI | Formula | Source / window | Guardrail and caveat |
|---|---|---|---|
| ME-NS-01 Completed local orders | Count distinct eligible orders with completed status and no full refund | Orders + refund/financial records; weekly/monthly cohort | Exclude test/demo; completion must match operations |
| ME-MKT-01 Search-to-product rate | Unique sessions opening a valid product detail ÷ unique sessions with catalog search | Search/product events; weekly | Exclude bot/test; clarify repeated searches |
| ME-ORD-01 Order acceptance rate | Eligible submitted orders accepted by vendor ÷ eligible orders submitted | Orders/events; cohort by submit date | Track cancellations/stock errors separately |
| ME-ORD-02 Order completion rate | Eligible orders completed ÷ eligible orders submitted, matured over chosen window | Order lifecycle; cohort | Do not compare immature orders |
| ME-VND-01 Active vendor rate | Approved vendors with at least one active, available listing and required order response ÷ approved vendors | Vendor/listing/order data; weekly | Define “active” and freshness threshold |
| ME-FIN-01 Reconciliation variance | Sum absolute unresolved difference between provider/payment/order/ledger amounts | Reconciliation records; daily | Target should be zero beyond rounding; finance owner |
| ME-OPS-01 Support contact rate | Orders with at least one support case ÷ eligible orders | Support system + orders; weekly | Requires support ticket IDs and privacy policy |
| ME-RET-01 Repeat customer rate | Customers with a second accepted order within 90 days ÷ customers with first accepted order whose 90-day window matured | Orders by cohort | Proposed window; validate with purchase cycle |

These are definitions only. Baseline, target, instrumentation, owner and data quality must be approved; no measured result is asserted.

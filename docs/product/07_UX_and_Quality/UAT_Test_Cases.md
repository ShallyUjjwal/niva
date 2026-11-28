# User Acceptance Test Cases

**Owner:** Product + pilot operations (proposed) · **Audience:** Customer/vendor pilot participants, QA, product · **Status:** Draft; must run in staging · **Version:** 1.0 / 2026-11-24

| UAT ID | Actor / steps | Pass condition | Evidence |
|---|---|---|---|
| UAT-01 | Customer selects a known supported location, finds a real listing, reviews vendor/price and adds it to cart | Listing is available, correct vendor and server-backed amount is understandable | Screen recording only with consent; order/test record ID |
| UAT-02 | Customer submits COD order, refreshes order history, follows status | One persisted order; status/events match vendor action | Order and event IDs; no payment claimed |
| UAT-03 | Vendor logs in, updates own stock, sees and advances own order | Changes persist; another vendor cannot access it | Vendor account role and API audit record |
| UAT-04 | Admin reviews a pending vendor and inspects an audited action | Only admin can act; action reason and actor are recorded | Audit entry |
| UAT-05 | Customer tries provider-backed payment in test mode | UI accurately states disabled/test state and no false paid order occurs | Payment state; provider evidence if sandbox enabled |
| UAT-06 | Mobile customer encounters empty/error/unsupported coverage | Clear explanation and recovery path; no fabricated result | Device/browser and issue notes |

Record build/version, environment, participant role, result, defect and retest. Do not test real money or customer data in UAT without explicit operational approval.

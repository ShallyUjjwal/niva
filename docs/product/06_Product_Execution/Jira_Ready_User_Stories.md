# Jira-Ready User Stories

**Owner:** Product manager (proposed) · **Audience:** Engineering, QA, delivery lead · **Status:** Candidate tickets; not created in Jira · **Version:** 1.0 / 2026-11-24

## US-ORD-01 — Place an accurate order

**Epic:** EPIC-COM-01 · **Priority:** Must · **As a** signed-in customer, **I want** to submit available catalog items with a clear delivery/payment choice, **so that** I receive a persisted order and trustworthy receipt. **Current status:** Partially implemented.

**Acceptance:** Link AC-ORD-01. Revalidate stock and server prices; persist order, item snapshots and events atomically; enforce the same client reference on retry; provide actionable conflict on stale item; do not show success for failed order creation. **Dependencies:** approved delivery area and service promise. **Tests:** QA-ORD-01. **Analytics:** EVT-ORD-01. **Estimate:** Team to size.

## US-GDN-01 — Persist my plant-care records

**Epic:** EPIC-GDN-01 · **Priority:** Must before marketing My Garden as persistent · **As a** signed-in gardener, **I want** plant records and care/journal actions saved to my account, **so that** they remain after refresh and private to me. **Current status:** Not implemented end-to-end.

**Acceptance:** AC-GDN-01; owner-scoped API, migration, reload and cross-account test; sample identity removed; data retention and deletion behavior defined. **Dependencies:** product data model and privacy review. **Tests:** future QA-GDN-01. **Estimate:** Team to size.

## US-FIN-01 — Reconcile marketplace money

**Epic:** EPIC-FIN-01 · **Priority:** Must before paid mode · **As an** admin/finance operator, **I want** order, payment, refund, commission and vendor payout states reconciled, **so that** discrepancies are visible and actioned. **Current status:** Code exists; external operation unverified. **Acceptance:** AC-FIN-01 plus provider sandbox, double-entry/ledger review, operator approval and payout transfer reconciliation. **Dependencies:** finance policy and provider accounts. **Tests:** QA-FIN-01. **Estimate:** Team to size.

Additional candidate stories: [User Stories](../03_Product_Requirements/User_Stories.md). Do not treat this file as an issue tracker import or assigned sprint commitment.

# Bug Severity and Priority Framework

**Owner:** QA lead / product lead (proposed) · **Audience:** Engineering, QA, support, product · **Status:** Proposed triage standard · **Version:** 1.0 / 2026-11-24

| Severity | Definition | NIVA examples |
|---|---|---|
| Sev-1 Critical | Active money loss, broad account/data exposure, unsafe access, unrecoverable data loss or platform-wide outage | Unauthorized order/payment access; private garden photos exposed; ledger corruption |
| Sev-2 High | Core purchase/onboarding/fulfillment blocked for cohort; material financial/security risk with workaround limited | Duplicate charge, oversell, incorrect vendor access, all checkout fails |
| Sev-3 Medium | Important workflow degraded, recoverable; limited scope or workaround exists | Search filter wrong for subset; booking status confusion; profile save failure |
| Sev-4 Low | Cosmetic or minor usability issue without material task failure | Visual spacing or low-impact copy inconsistency |

Priority combines severity, reach, active exposure, workaround, regulatory/financial impact and release timing. P0 means immediate stop/mitigation; P1 blocks public launch; P2 schedule based on value; P3 backlog. Product owns priority; engineering/QA provide impact evidence. For security or money issues, preserve logs and follow incident plan, not public issue comments with user data.

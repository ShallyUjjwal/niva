# Launch Readiness Checklist

**Owner:** Release manager + founder (proposed) · **Audience:** Cross-functional launch team · **Status:** Open; evidence must be attached · **Version:** 1.0 / 2026-11-24

| Gate | Check | Status from this audit |
|---|---|---|
| Scope | Geography, cohort, vendor terms, delivery and support promise approved | Open / founder input |
| Product | End-to-end catalogue→checkout→fulfillment tested with real pilot vendor data | Not verified in target environment |
| My Garden | Remove sample identity or deliver persisted account data before promotion | Gap confirmed in code |
| Security | Production config, TLS/CORS, secret management, ownership, uploads, privacy/legal review | Source controls present; deployment/legal not verified |
| Payments | Live provider, webhook/refund acceptance, reconciliation and terms | Disabled in deployment defaults; not externally verified |
| Email | Verification/recovery delivered and monitored | Provider disabled by default; not verified |
| Storage | Private persistent bucket, access policy, retention/deletion acceptance | Adapter present; bucket not verified |
| Database | Migration status/verify, backup, restore and rollback process | No DB target available during audit |
| Operations | Support rota, escalation, refund/payout, moderation and incident process | Owner/process must be assigned |
| Quality | Current build, full test suites, mobile/accessibility UAT and defect disposition | Safety tests pass; lint has warnings; full suite/build not run |
| Observability | Logs, health, alerts, response ownership and dashboards | Code/config exists; live monitoring not verified |

No row is complete without evidence link, date, environment, and named approver. Any open critical/high issue, money/privacy uncertainty, or absent recovery owner is a no-go.

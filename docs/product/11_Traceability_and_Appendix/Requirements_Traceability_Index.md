# Requirements Traceability Index

**Owner:** Product operations (proposed) · **Audience:** Product, engineering, QA, analytics · **Status:** Initial index; implementation/test evidence not all rerun · **Version:** 1.0 / 2026-11-24

| Chain | IDs | Canonical documents |
|---|---|---|
| Local discovery | BO-01 → F-MKT-01 → FR-MKT-01 → US-MKT-01 → AC-MKT-01 → QA-MKT-01 → ME-MKT-01 | Strategy, FRD, Stories, AC, Test Scenarios, KPI Definitions |
| Commerce lifecycle | BO-01 → F-ORD-01/02 → FR-ORD-01/02 → US-ORD-01/02 → AC-ORD-01/02 → QA-ORD-01/02 → ME-ORD-01/02 | PRD, FRD, Stories, Test Scenarios, Analytics |
| Vendor operations | BO-02 → F-VND-01 → FR-VND-01 → US-VND-01 → AC-VND-01 → QA-VND-01 → ME-VND-01 | Requirements, QA, Analytics |
| Money safety | BO-04 → F-FIN-01 → FR-PAY-01 → US-FIN-01 → AC-FIN-01 → QA-FIN-01 → ME-FIN-01 | Finance, technical, test and metric docs |
| Garden continuity | BO-03 → F-GDN-01 → FR-GDN-01 → US-GDN-01 → AC-GDN-01 → QA-GDN-01 → ME-RET-01 | PRD, ADR, QA, retention docs |
| Safe launch | BO-04 → F-OPS-01/F-ADM-01 → FR-OPS-01 → AC-ADM-01 → QA-OPS-01 → ME-OPS-01 | TRD, security, release, health report |

## Gaps

QA-GDN-01 is future work because care persistence is absent. Event IDs and ME metrics are proposed and not instrumented/verified. Provider acceptance and production UAT need separately dated evidence. Maintain this index when an ID changes; never mark a chain closed solely because UI/API/schema exists.

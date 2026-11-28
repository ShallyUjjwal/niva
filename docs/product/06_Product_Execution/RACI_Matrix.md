# RACI Matrix

**Owner:** Product operations (proposed) · **Audience:** Founder and delivery team · **Status:** Role-based proposal; names unassigned · **Version:** 1.0 / 2026-11-24

R = Responsible, A = Accountable, C = Consulted, I = Informed. A named accountable person must be selected before launch.

| Activity | Founder | Product | Eng | QA | Ops/support | Finance/legal/security |
|---|---|---|---|---|---|---|
| Launch scope/geography/vendor terms | A | R | C | I | C | C |
| Requirements and discovery | C | A/R | C | C | C | I |
| Architecture and API | I | C | A/R | C | C | C |
| Test strategy/UAT | I | C | R | A/R | C | C |
| Production provisioning/secrets | A | I | R | C | R | C |
| Database migration/backup/restore | I | I | R | C | A/R | C |
| Payment/refund/reconciliation | A | C | R | C | R | R/C |
| Incident response and customer communication | A | C | R | I | R | C |
| Privacy/security acceptance | A | C | R | C | C | R |

This matrix assigns roles, not actual people. Confirm all “A” entries and on-call coverage with the founder.

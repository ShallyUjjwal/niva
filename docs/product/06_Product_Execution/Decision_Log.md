# Decision Log

**Owner:** Product operations (proposed) · **Audience:** Founder and delivery team · **Status:** Repository-inferred decisions plus open decisions · **Version:** 1.0 / 2026-11-24

## Decisions evidenced in current implementation

| ID | Decision reflected in code/config | Rationale visible in repository | State |
|---|---|---|---|
| D-01 | Express API is authoritative for auth, role and ownership | Prevent client role/data authority | Implemented; owner confirmation pending |
| D-02 | Production migrations run explicitly through checksum-aware runner | Avoid silent schema mutation | Implemented; release execution unverified |
| D-03 | Online payment stays disabled by default; provider-confirmed state required | Avoid false paid claims | Configured; correct gate to retain until acceptance |
| D-04 | Garden images use private signed access | Protect user-uploaded imagery | Code present; target bucket unverified |

## Decisions required

| ID | Question | Decision owner | Due point |
|---|---|---|---|
| O-01 | Initial city/society and supported delivery radius? | Founder / operations | Before M0 |
| O-02 | COD-only pilot or provider-backed online payments? | Founder / finance | Before launch scope |
| O-03 | Commission, payout cadence, refund/cancellation policy? | Founder / finance/legal | Before vendor contract |
| O-04 | Who owns support, moderation, incidents and privacy requests? | Founder | Before public access |
| O-05 | Is My Garden care tracking in initial launch? | Founder / product | Before customer claims |

No stakeholder decision is invented in this log. Add decision date, rationale and affected IDs when approved.

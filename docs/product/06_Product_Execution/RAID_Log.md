# RAID Log: Risks, Assumptions, Issues, Dependencies

**Owner:** Product operations (proposed) · **Audience:** Founder, cross-functional leads · **Status:** Initial open log · **Version:** 1.0 / 2026-11-24

| ID / type | Item | Impact / likelihood | Owner | Mitigation / next action | Status |
|---|---|---|---|---|---|
| R-01 Risk | Payment/refund adapter not verified with provider | High / unknown | Finance + Eng | Sandbox acceptance and reconciliation before live mode | Open |
| R-02 Risk | No scheduled off-host backup evidence | High / medium | Ops | Schedule, alert, restore drill | Open |
| R-03 Risk | My Garden care data is non-persistent | Medium / high if advertised | Product + Eng | Remove promise or implement account-scoped persistence | Open |
| R-04 Risk | Email provider defaults disabled | High for self-service recovery | Ops | Configure sender and test delivery before relying on recovery | Open |
| R-05 Risk | Current DB target/schema state not verified | High / unknown | Eng | Provision staging DB; run status/verify | Open |
| A-01 Assumption | Local users/vendors value the marketplace loop | High / unknown | Product | Research and bounded pilot; see assumptions register | Validate |
| I-01 Issue | Lint emits multiple warnings | Low / known | Eng | Triage unused and effect warnings | Open |
| D-01 Dependency | Launch needs founder decisions and external accounts | High / certain | Founder | Assign owners and approve scope/provider use | Open |

Risk ratings are qualitative and should be refreshed with evidence. No incident or mitigation completion is implied.

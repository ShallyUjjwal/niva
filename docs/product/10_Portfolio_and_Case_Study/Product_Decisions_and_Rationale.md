# Product Decisions and Rationale

**Owner:** Product lead (proposed) · **Audience:** Interviewers, product team, founder · **Status:** Evidence and proposals separated · **Version:** 1.0 / 2026-11-24

| Decision area | Repository evidence | PM rationale / proposal | Approval state |
|---|---|---|---|
| Order authority | Server routes calculate/validate order state; transaction and retry logic exist | Keep price, inventory and status server-authoritative | Inferred from implementation; confirm owner |
| Payment launch | Deployment defaults set live payments off; startup requires provider config for live mode | COD-first limited pilot until provider acceptance | Proposal; founder approval required |
| Vendor payouts | Ledger/payout state is recorded but transfer is manual | Avoid promising automated settlement; define reconciliation and dual control | Operational gap; founder/finance input |
| My Garden | UI state and initial garden data live in frontend context | Persist user-owned data or remove durable-care claims | Evidence-backed product gap; scope approval pending |
| Product breadth | Services/community/lend/AI expand beyond commerce | Validate core marketplace loop before adding breadth | Strategic hypothesis, not user finding |

This rationale does not attribute decisions to a stakeholder unless repository evidence records the decision owner and date.

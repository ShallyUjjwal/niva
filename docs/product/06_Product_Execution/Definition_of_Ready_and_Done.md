# Definition of Ready and Done

**Owner:** Product + engineering + QA (proposed) · **Audience:** Delivery team · **Status:** Proposed team agreement · **Version:** 1.0 / 2026-11-24

## Definition of Ready

- Problem and target user are clear; evidence vs assumption is labeled.
- Story references BO/F/FR/AC IDs and has a measurable intended outcome.
- Acceptance and negative/edge cases are explicit; API, role, ownership and data source are understood.
- Dependencies, migration, privacy, security, accessibility, analytics and support implications are identified.
- UX states cover loading, empty, success, error and unavailable provider/coverage where relevant.
- Team has estimated the work and can test it in an isolated environment.

## Definition of Done

- Code reviewed; functional behavior meets acceptance criteria; lint/type/build and relevant unit/API/browser checks pass with results recorded.
- Authorization and cross-account isolation are tested; failures do not create partial order, payment, booking or ledger state.
- Database migration is ordered, checksum-safe, documented, and tested against fresh plus existing data as applicable.
- Logs/metrics do not expose secrets or unnecessary personal data; operational alert/support/rollback notes are updated.
- UX is responsive, keyboard accessible, and error states honest; analytics events are validated and privacy-reviewed.
- Feature is deployed and externally accepted where providers are involved; otherwise status remains **UNVERIFIED**.

“Merged” or “screen exists” alone does not meet Done. This is a proposed policy awaiting team agreement.

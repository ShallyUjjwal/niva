# Non-Functional Requirements (NFR)

**Owner:** Engineering / security / operations (proposed) · **Audience:** Engineering, QA, SRE, product · **Status:** Baseline; numeric SLOs proposed for validation · **Version:** 1.0 / 2026-11-24

| ID | Requirement | Acceptance target / status |
|---|---|---|
| NFR-SEC-01 | Enforce least-privilege role and row ownership, secure password/session flows, validate uploads, protect private images, redact secrets | Security tests and deployed review required; no penetration test claimed |
| NFR-DATA-01 | Order, inventory and financial writes remain consistent across retries/failures | Transaction and integrity tests; live concurrency/load baseline absent |
| NFR-PRIV-01 | Collect only needed personal data; authorize access; define retention, deletion and breach process | Policy/legal review required; not established by source alone |
| NFR-AVAIL-01 | Health check reflects database readiness; graceful shutdown drains requests | Code/config present; no production availability history |
| NFR-PERF-01 | Establish p95 API and web interaction targets under pilot load | Proposed: p95 read < 500 ms and write < 1 s excluding external providers; validate against hosting/provider baseline before adopting |
| NFR-OPS-01 | Recovery objective, backup schedule, alerts and restore process meet approved target | Proposed RPO ≤24 h / RTO ≤2 h; no scheduled production backup verified |
| NFR-ACCESS-01 | Core customer, vendor and admin journeys work on supported mobile and desktop sizes and keyboard flows | Responsive E2E tests exist; accessibility audit and assistive-technology evidence absent |
| NFR-SCALE-01 | Rate limits, socket limits, DB pool and storage scale with known topology | In-memory limiter caveat exists; load tests and shared limiter store required before multi-instance scale |

All numerical thresholds above are proposed targets, not measured results or approved SLOs. See [Test Strategy](../07_UX_and_Quality/Test_Strategy.md).

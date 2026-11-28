# Architecture Decision Records (ADRs)

**Owner:** Engineering lead (proposed) · **Audience:** Engineering, product, operations · **Status:** Existing decisions inferred from implementation; confirm owners · **Version:** 1.0 / 2026-11-24

## ADR-01: Express API owns policy and database access

**Decision in code:** React SPA calls Express; API validates/authenticates and talks to PostgreSQL. **Rationale:** central authority for role, price, stock and workflow state. **Consequence:** API must maintain stable contracts and account-scoped authorization. **Status:** Implemented.

## ADR-02: PostgreSQL migrations are explicit and checksum tracked

**Decision in code:** ordered migration registry, ledger and verify/baseline commands; app startup does not silently migrate production. **Rationale:** fail on drift and require operator review. **Consequence:** release process must run backup → status/verify → migration → verify. **Status:** Tooling present; target DB unverified.

## ADR-03: Provider adapters are optional and fail closed for live payments

**Decision in code:** disabled payment provider is default; live startup needs explicit config; webhook raw bytes are verified. **Rationale:** don't equate test state with paid funds. **Consequence:** online checkout unavailable until externally accepted. **Status:** Implemented in source; provider unverified.

## ADR-04: Garden images use adapter storage and signed private links

**Decision in code:** storage adapter streams objects; private garden image access uses expiring signatures. **Rationale:** avoid public access to user-uploaded room photos. **Consequence:** hosted deployment must provision private persistent storage and protect signing keys. **Status:** Code present; bucket unverified.

## Proposed ADR-05: Persist My Garden domain data before marketing care tracking

**Proposal:** account-scoped API/database records for plants, care actions and journal; client cache is non-authoritative. **Reason:** current feature is local state. **Decision owner:** engineering + product; founder approves scope. **Status:** NOT DECIDED / planned.

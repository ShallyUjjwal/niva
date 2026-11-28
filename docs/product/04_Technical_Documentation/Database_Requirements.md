# Database Requirements

**Owner:** Engineering / data owner (proposed) · **Audience:** Engineering, QA, operations · **Status:** Schema inspected; live DB not verified · **Version:** 1.0 / 2026-11-24

## Current model areas

PostgreSQL schema/migrations cover users and roles; cities/societies and vendors; categories, plants/listings, reviews and installers; cart, wishlist, addresses; orders, order items/events; service definitions/areas/bookings/reviews; community posts/interactions; garden generations; waitlist; lend/borrow listings, requests and conversations; email tokens; payment/refund/webhook/audit records; order financial snapshots, vendor ledger and payout records. Detailed authoritative shape is `database/schema/schema.sql` plus `database/migrations/registry.mjs` and registered migration files.

## Data integrity expectations

Use foreign keys for ownership and relationships, uniqueness for idempotency and identities, check/enum constraints for status domains, transactional writes for orders and financial transitions, and immutable/auditable records where money or admin decisions are involved. Order rows should retain item/price/commission snapshots; current listing edits must not rewrite history. Migration checksum drift is a release failure. Existing populated schema without ledger requires deliberate verify/baseline rather than automatic migration.

## Open gaps

The migration runner could not verify a live target because no `DATABASE_URL` was configured in the audited shell. My Garden customer plant/care state is absent from the persisted product flow. Backup utility exists, but scheduling/off-host retention and restore in target environment are unverified. Confirm PII retention, deletion/anonymization, indexes under production query plans, transaction isolation and recovery policy before scale.

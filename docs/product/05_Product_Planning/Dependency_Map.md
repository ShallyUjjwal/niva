# Dependency Map

**Owner:** Product operations / engineering (proposed) · **Audience:** Delivery, release, founder · **Status:** Current known dependencies · **Version:** 1.0 / 2026-11-24

| Initiative | Depends on | Blocks / risk |
|---|---|---|
| Catalogue-to-order UAT | Staging DB + migrations, seed/real vendor data, location coverage, customer/vendor accounts | Blocks credible pilot |
| Online payment | Provider account, credentials, callback domain/TLS, webhook config, finance/refund policy, test evidence | Blocks paid checkout |
| Email recovery | Verified sender, provider key, public app URL, deliverability handling | Blocks reliable self-service recovery |
| Hosted uploads | Private persistent bucket, restricted credentials, storage env and lifecycle policy | Blocks durable/private image use |
| Production release | Exact CORS origin, JWT secret, proxy topology, database, storage, health/logging, rollback process | Blocks deployment |
| Vendor settlement | Approved commission/contract, payment settlement, bank transfer process, reconciliation review | Blocks operational payout promise |
| Persisted My Garden | Product scope, schema/API, owner-level access rules, retention and migration | Blocks durable care feature |
| Community exchange | Moderation, safety and dispute ownership | Blocks broad promotion |

Critical chain: founder scope decisions → staging resources → migration/backup safety → provider and journey acceptance → limited pilot. No dates are assigned until owners and dependencies are confirmed.

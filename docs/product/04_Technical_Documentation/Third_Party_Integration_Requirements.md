# Third-Party Integration Requirements

**Owner:** Engineering / vendor operations (proposed) · **Audience:** Product, engineering, finance, SRE · **Status:** Adapters present; real accounts unverified · **Version:** 1.0 / 2026-11-24

| Integration | Current code/config | Launch acceptance |
|---|---|---|
| PostgreSQL host | `pg` pool; explicit migration runner; Render blueprint expects external DB | TLS/network policy, least privilege, migration/backup/restore drill, capacity check |
| Payment provider | Razorpay adapter, order initiation, webhook HMAC/idempotency, verification/refunds | Sandbox test end-to-end, replay/mismatch/refund/reconciliation; then approved live account and finance sign-off |
| Email | Resend adapter; disabled default; memory/file test adapters | Verified sender domain, delivery/bounce handling, account recovery and anti-enumeration checks |
| Object storage | Local/S3 adapter; private access through API | Private bucket policy, credentials scope, upload/download/delete, lifecycle, backup and signed URL acceptance |
| AI image generation | Leonardo primary and Hugging Face fallback; test mock exists | Credential/plan/quota, cost ceiling, timeout/failure, acceptable output, retention and consent validation |
| Hosting / DNS / TLS | Docker, Render and Vercel configs | Provisioned staging, origin/CSP/CORS checks, health, logs, graceful shutdown and rollback drill |

Secrets must stay server-side and must not appear in frontend `VITE_*` variables, logs, documentation, or checked-in env files. Provider availability does not equal customer-facing service-level commitment.

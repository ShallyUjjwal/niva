# Edge Cases and Exception Handling

**Owner:** Product + QA (proposed) · **Audience:** Engineering, QA, support · **Status:** Requirements for acceptance · **Version:** 1.0 / 2026-11-24

| Area | Edge case | Expected product behavior |
|---|---|---|
| Identity | Expired, revoked or role-demoted token; account deleted | Reject protected request; clear session and explain reauthentication |
| Catalogue | Listing archived, slug ambiguous, stock changes between view and checkout | Show unavailable/selection error; no stale or duplicate charge |
| Cart | Guest cart contains obsolete or non-orderable item; merge conflict after login | Preserve valid lines, report invalid lines, avoid silent loss or quantity overshoot |
| Checkout | Double-click, network timeout after commit, duplicate client reference | Disable concurrent submission; replay same logical order; do not fabricate receipt |
| Inventory | Two customers reserve final units concurrently | Transaction/locking ensures no oversell; one request receives actionable conflict |
| Payment | Provider timeout, webhook replay, invalid signature, amount mismatch, refund failure | Keep reconciliable state; never claim paid/refunded prematurely; expose safe retry/support path |
| Services | Simultaneous same-slot bookings, vendor reschedule, cancellation or no-show | Enforce capacity atomically and record lifecycle; show next action |
| Upload/AI | Spoofed MIME, oversized file, private link expiry, provider/storage outage | Reject invalid bytes; no public private-image access; preserve honest retry/failure state |
| Community/exchange | Cross-account access, abusive post, blocked member, unsafe handoff | Enforce participant/owner checks and provide moderation/support path |

These are expected behaviors to test, not proof each path is covered. Link to [Test Scenarios](../07_UX_and_Quality/Test_Scenarios.md) and [Security Requirements](../04_Technical_Documentation/Security_and_Privacy_Requirements.md).

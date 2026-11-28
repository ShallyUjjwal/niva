# API Requirements and Contracts

**Owner:** Technical product / engineering (proposed) · **Audience:** Frontend, backend, QA, integrations · **Status:** Route inventory from current source; formal OpenAPI contract absent · **Version:** 1.0 / 2026-11-24

## API conventions

REST endpoints are mounted under `/api`; auth uses `Authorization: Bearer <JWT>`. Error handler returns generic server errors with request IDs and maps common database constraint errors. Use JSON for normal requests; payment webhook receives raw JSON bytes before body parser. Upload endpoints accept a single image with MIME, byte-signature and size checks. Pagination and response shapes should be documented/tested as stable contracts.

## Principal route families

| Domain | Current route examples | Authorization boundary |
|---|---|---|
| Identity | `/api/auth/signup`, `/login`, `/me`, `/verify-email`, `/reset-password` | Public auth flows; authenticated profile/revocation |
| Catalogue/vendors | `/api/plants`, `/api/vendors`, `/api/categories` | Public read; vendor-owned writes; admin moderation |
| Account | `/api/account/cart`, `/wishlist`, `/addresses` | Customer account-scoped |
| Commerce/payment | `/api/orders`, `/api/orders/:id/status`, `/api/orders/:id/payment`, `/api/webhooks/payments/:provider` | Customer/vendor/admin ownership; signed provider webhook |
| Finance | `/api/admin/settlements`, `/payments/:id/refund`, `/api/vendors/me/earnings` | Admin or owning vendor |
| Services | `/api/services/catalog`, `/bookings`, `/mine`, `/my/bookings` | Public discovery; customer/vendor ownership |
| Community/exchange | `/api/community`, `/api/lend/*` | Public/optional reads; authenticated actor/participant checks |
| Garden | `/api/garden/recreate`, `/generations` | Authenticated user; owner-scoped private images/history |

## Contract gaps

No formal OpenAPI schema was identified. Generate and version one from actual handlers before external API consumers or integrations depend on behavior. Define consistent error codes, pagination, idempotency semantics, deprecation rules and webhook operational response. Do not publish provider secrets, tokens, or personal data in examples.

# Event Tracking Specification

**Owner:** Product analytics / engineering (proposed) · **Audience:** Frontend, backend, data, privacy · **Status:** Draft schema; no instrumentation claim · **Version:** 1.0 / 2026-11-24

## Common envelope (proposed)

`event_name`, `event_version`, UTC `occurred_at`, pseudonymous `session_id`, optional pseudonymous `user_id`, `environment`, `feature_id`, and non-sensitive structured properties. Backend events should use request/order identifiers that do not reveal credentials. Maintain schema version and allowlist; reject unknown personal fields.

## Events

| Event ID | Trigger and owner | Required properties | Prohibited properties |
|---|---|---|---|
| EVT-MKT-01 catalog_search | Search submitted; frontend | category, filter names, result count, coverage state | Raw email/address or arbitrary full query string |
| EVT-MKT-02 product_view | Real catalog item opened; frontend | listing/vendor IDs, availability | Mock item presented as live |
| EVT-ORD-02 order_created | DB transaction commits; backend | opaque order ID, payment mode, fulfillment type, amount/currency in restricted analytics | Client-reported success or card data |
| EVT-ORD-03 order_status_changed | Lifecycle update commits; backend | old/new status, actor role, elapsed time | Actor token or customer message |
| EVT-VND-01 vendor_action | Listing/order operation commits; backend | vendor ID, operation, result and latency | Vendor credential or payout account |
| EVT-FIN-01 reconciliation_result | Restricted finance job/manual action | variance bucket, status, provider and internal IDs | API secret, webhook raw body |

Use exactly-once semantics only where guaranteed; otherwise deduplicate by durable domain event ID. Separate local/test/demo from production and support deletion requests. These events are not yet evidenced in current implementation.

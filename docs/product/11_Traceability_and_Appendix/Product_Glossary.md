# Product Glossary

**Owner:** Product operations (proposed) · **Audience:** Cross-functional team · **Status:** Working definitions · **Version:** 1.0 / 2026-11-24

| Term | NIVA meaning |
|---|---|
| Catalog item/listing | A plant, seed or pot product and its vendor-specific offer/availability; distinguish shared plant identity from vendor listing |
| Vendor | Nursery/store account that owns a vendor profile and listings; current role and row ownership are checked by API |
| Society/location | Coverage/location records used for local discovery and delivery eligibility; not a user’s exact delivery address |
| Order lifecycle | Persisted order status and events from submission through vendor fulfillment, cancellation or completion |
| Payment status | Provider/COD state; `test` is not equivalent to paid or money received |
| Vendor ledger | Accounting entries for vendor payable, commission, refund and payout reservation; payout entry does not itself move funds |
| Service booking | Customer request for a vendor-provided garden service with date/slot/status history |
| Garden generation | AI-generated garden visualization and private image history; distinct from My Garden plant-care records |
| My Garden | UI dashboard for personal plant/care records; current care records are local/demo, not account-persisted |
| Implemented | Supported by code; tests/environment status must still be separately stated |
| Verified | Executed in a named environment with recorded evidence; does not imply production acceptance |
| Pilot | Bounded, staffed real-world trial with agreed guardrails; no NIVA pilot is claimed here |

Related: [status vocabulary](../README.md#status-vocabulary), [Feature Status Register](Feature_Status_Register.md).

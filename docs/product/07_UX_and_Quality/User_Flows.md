# User Flows

**Owner:** Product design (proposed) · **Audience:** Design, frontend, backend, QA · **Status:** Current intended flow inferred from code; validate in browser · **Version:** 1.0 / 2026-11-24

## Customer commerce

```mermaid
flowchart LR
  A[Home / Search] --> B[Product detail]
  B --> C[Cart]
  C --> D{Signed in?}
  D -- No --> E[Login / Signup]
  E --> F[Review delivery and payment]
  D -- Yes --> F
  F --> G[POST order: server validates stock and totals]
  G --> H[Persisted order receipt]
  H --> I[Vendor fulfillment status / customer tracking]
  G --> J[Conflict or error with retry]
```

## Vendor onboarding and fulfillment

Customer signup → vendor registration → pending status → admin review/approval → vendor token role → vendor listing and stock management → customer order → vendor advances allowed status → customer tracks. Test rejected/suspended accounts, ownership, stale stock and cancellation/refund paths.

## Service booking and AI garden

Service: discover vendor service → choose eligible area/date/slot → authenticated booking → vendor response/reschedule → tracking/review. Garden Builder: upload image/answers → backend validates → provider generation → storage → signed result/history. Provider or storage failure must not be presented as success. See [Use Cases](../03_Product_Requirements/Use_Cases.md).

# Feature Specifications

**Owner:** Product manager (proposed) · **Audience:** Design, engineering, QA · **Status:** Current-state specs; proposed gaps explicit · **Version:** 1.0 / 2026-11-24

| Feature | User value | Current behavior/evidence | Required completion |
|---|---|---|---|
| F-MKT-01 Catalogue | Find plant and vendor options | React shop/explore views call plant/vendor APIs; mock content also remains in frontend data | Prove each shown item is live/available; clarify empty/error state and location coverage |
| F-ORD-01 Commerce | Submit correct order | Context builds client reference; API validates and stores orders, item snapshots, events and calculated money | Verify stock races, all payment paths, cancellations and live delivery workflow |
| F-VND-01 Vendor portal | Manage storefront and fulfill | Vendor registration, listing/image APIs, order, service and earnings views exist | Train/observe vendors; verify stock accuracy and operating SLA |
| F-FIN-01 Finance | Account for commission and payout | Financial snapshot, ledger, reconciliation and payout records exist | Provider acceptance, accounting review, bank transfer controls |
| F-SRV-01 Services | Book local gardening help | Service catalog, areas, slots, booking lifecycle and review routes exist | Validate provider attendance, notification and dispute process |
| F-GDN-01 My Garden | Track owned plants and care | React state, seeded initial garden, care actions and subscription selection | Server-persist plants, care actions, journals and identity; define subscription product |
| F-COM-01 / F-LEND-01 | Share and exchange locally | Feed operations and lend/borrow requests/messages are server-backed | Persist remaining community actions and define moderation/safety operations |
| F-AI-01 Garden Builder | Visualize a gardening design | Provider adapters, uploads and private design history APIs exist | Verify paid provider, storage, latency/failure, retention and consent in target environment |

IDs are the cross-document contract; see the [Feature Status Register](../11_Traceability_and_Appendix/Feature_Status_Register.md).

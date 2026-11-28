# Use Cases

**Owner:** Product / business analysis (proposed) · **Audience:** Design, engineering, QA, operations · **Status:** Current workflows and gaps · **Version:** 1.0 / 2026-11-24

| ID | Actor and goal | Main flow | Exceptions / source |
|---|---|---|---|
| UC-01 Browse local plants | Guest/customer finds a listing | Select location → search/filter → open listing/vendor | No coverage, stale/unavailable listing, API error; `/api/plants`, `/api/vendors` |
| UC-02 Checkout | Customer places a plant order | Sign in → review cart → choose delivery/payment → server validates → order receipt | Stock changed, location invalid, retry, duplicate reference, payment disabled; `/api/orders` |
| UC-03 Fulfill an order | Vendor advances order | Vendor sees owned order → accept/decline → update lifecycle → customer views progress | Invalid transition, cancellation, refund, missing stock; order events/status route |
| UC-04 Onboard vendor | Customer becomes a vendor | Register → submit store → pending admin review → approved vendor manages stock | Duplicate store, rejected/suspended status; `/api/vendors`, admin status route |
| UC-05 Book a garden service | Customer requests provider slot | Browse service → select date/slot → create booking → vendor responds → track/review | Slot capacity race, vendor reschedule, customer cancellation, complaint |
| UC-06 Save AI design | Signed-in gardener generates a design | Upload validated image → answer wizard → provider generation → private storage/history | Provider unavailable, invalid image, storage failure, history write failure |
| UC-07 Neighborhood exchange | Member coordinates borrowing | Create listing → request → owner responds → participants message | Unauthorized participant, closed listing, abuse or unsafe handoff |

Detailed scenarios: [Test Scenarios](../07_UX_and_Quality/Test_Scenarios.md). Current My Garden plant-care data is local-only; it is not a completed persisted use case.

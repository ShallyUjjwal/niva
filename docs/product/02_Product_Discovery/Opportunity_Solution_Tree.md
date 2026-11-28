# Opportunity Solution Tree

**Owner:** Product lead (proposed) · **Audience:** Product, design, engineering · **Status:** Hypothesis tree · **Version:** 1.0 / 2026-11-24

**Desired outcome (BO-01):** A customer can confidently order a suitable plant from an eligible local vendor and receive the order as promised. Baseline and target are unknown.

| Opportunity branch (hypothesis) | Candidate solution | Existing evidence | Validation before investment |
|---|---|---|---|
| OPP-01: Find relevant nearby inventory | Search/filter by catalogue and location; surface vendor stock | `/api/plants`, `/api/vendors`, `/api/locations` routes; UI exists | Test search success and stock freshness with users/vendors |
| OPP-02: Judge product and seller confidence | Product details, reviews, seller profile, delivery terms | Plant/vendor/review routes exist | Test trust comprehension; verify review integrity and return policy |
| OPP-03: Understand order progress | Persisted order events and role-specific status controls | Orders and events in API; tests exist | Compare UI status to real pilot fulfillment events |
| OPP-04: Keep vendor workflow manageable | Vendor inventory/order dashboard | Vendor API and portal exist | Observe listing maintenance and exception handling |

**Adjacent outcome (BO-03):** Improve post-purchase gardening continuity. My Garden care state is currently local/demo, so persistence is a prerequisite before testing retention claims. Candidate branch OPP-05 maps to F-GDN-01.

This tree organizes experiments; it does not rank customer needs without evidence. See [Hypotheses](Product_Hypotheses.md).

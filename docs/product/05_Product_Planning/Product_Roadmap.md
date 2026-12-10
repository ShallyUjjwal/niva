# Product Roadmap — NIVA

**Owner:** Product (proposed) · **Audience:** Founder, product, engineering, QA, operations · **Status:** Proposed priorities; no delivery dates or sprint commitments · **Version:** 1.1 / 2026-12-10

## Roadmap objective

Build a dependable hyperlocal plant-buying experience before expanding into additional features. The sequence below is a product recommendation based on the current documentation and known verification gaps. It is not a committed delivery plan or proof of customer demand.

## Prioritised roadmap

| Priority / horizon | Initiative | Why it matters | Scope | Exit criteria / evidence |
|---|---|---|---|---|
| **P0 — Now** | Verify and stabilise the core purchase journey | A customer must be able to find an item, understand the seller and terms, place an order, and understand what happens next. | Catalogue and product details; vendor listing/stock; account access; cart and COD checkout; order persistence and tracking; cancellation/exception handling; admin oversight. | End-to-end UAT passes for customer and vendor roles; stock and order integrity checks pass; permissions are verified; COD is displayed accurately; critical defects are resolved or explicitly accepted for a bounded pilot. |
| **P1 — Next** | Improve local discovery and delivery clarity | The key customer problem hypothesis is fragmented vendor discovery and uncertainty about nearby supply and delivery. | Validate search and catalogue relevance; make vendor location and delivery coverage understandable; define behaviour for unknown coverage; explore nearby contact-only alternatives when no vendor delivers. | Usability sessions show customers can find and compare relevant vendors; coverage rules are documented and tested for served, unserved, and unknown locations; no unconfirmed vendor is presented as delivery-eligible. |
| **P1 — Next** | Establish vendor and fulfilment operations | Reliable customer promises depend on accurate vendor stock, order acceptance, delivery handoff, and issue resolution. | Vendor onboarding/readiness; stock confirmation; order status responsibilities; delivery handoff; cancellation, refund, damaged-item and escalation processes. | Pilot process has named owners; stock and status events match real operations; exceptions are handled and recorded; support responsibilities are clear. |
| **P2 — Later** | Decide and deliver persistent garden experience | A useful post-purchase experience may encourage ongoing engagement, but current My Garden persistence is not verified and scope needs a decision. | Decide My Garden's intended job and MVP scope; if approved, implement account-scoped plant and care-history persistence. | Product decision documented; user value tested; data persists across sessions and is isolated by account; care experience passes usability testing. |
| **P2 — Later / dependency-led** | Provider-backed online payments and refunds | Online payment can add convenience but introduces financial, provider, security, and support dependencies. | Payment provider integration, trusted payment verification, refund workflow, reconciliation, finance operations. | Provider sandbox and production verification complete; duplicate notifications are safe; amount/currency are verified; refund and reconciliation process is tested. COD remains clearly distinguished. |
| **P3 — Explore after core reliability** | Services, community and neighbourhood exchange | These can broaden NIVA, but each introduces operational, moderation, trust, or safety requirements. | Improve service booking and provider fulfilment; define community moderation; assess lending/borrowing safety and handoff. | Demand is validated; accountable operators/moderators are identified; safety and dispute processes exist; end-to-end usage is demonstrated. |
| **P3 — Evidence-led optimisation** | Improve retention and operational scale | Optimisation is meaningful only after real usage and reliable measurement exist. | Instrument key funnel events; establish baselines; run focused search, conversion, repeat-purchase or retention experiments; scale infrastructure only when needed. | Event definitions and data quality are verified; baseline metrics exist; experiments have clear hypotheses and decision rules; scale work is justified by observed load. |

## Explicitly not in the current committed scope

The following remain future opportunities unless separately approved and validated:

- **Razorpay or another live payment gateway:** not to be described as active until a real provider integration is verified.
- **AI Garden Generator image generation:** not to be described as live until a working provider integration and end-to-end output are verified.
- **Society lending and borrowing:** not a core purchase-flow dependency; requires demand, safety, moderation, and handoff validation.
- **My Garden expansion:** scope is an open product decision; do not assume the desired feature set.

## Prioritisation rationale

1. **Trust before breadth:** fix the reliability and clarity of the purchase journey before adding more product areas.
2. **Validate the problem before building the solution:** local discovery and delivery coverage are hypotheses to test with plant buyers and vendors.
3. **Treat operational readiness as part of the product:** vendor stock, fulfilment, refunds, and customer support shape the real experience.
4. **Make dependencies visible:** payment providers, vendor capacity, moderation ownership, and data persistence affect sequencing.
5. **Use evidence to move work between horizons:** customer research, usability results, UAT, defect data, and pilot operations should change priority when they contradict current assumptions.

## Roadmap review cadence

Review after each meaningful discovery or pilot checkpoint, and whenever a critical dependency, risk, or product decision changes. For each initiative, record the evidence reviewed, decision, owner, and next checkpoint. Do not add calendar dates until capacity, ownership, and dependencies are agreed.

**Evidence limitation:** This roadmap is a proposed prioritisation, not a validated market strategy, approved budget, sprint plan, launch commitment, or delivery forecast. Implementation and verification status must be taken from the Feature Implementation & Verification Register and current QA evidence.

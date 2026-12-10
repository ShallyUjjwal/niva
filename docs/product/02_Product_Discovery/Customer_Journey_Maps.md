# Customer Journey Map — Urban Plant Buyer

**Owner:** Product (proposed) · **Audience:** Product, design, engineering, operations · **Status:** Hypothesis-based journey; not validated through customer research · **Version:** 1.1 / 2026-12-10

## Purpose and scope

This map describes a likely journey for an urban customer trying to buy an indoor plant. It combines the persona hypothesis with NIVA's documented product touchpoints. It is a product-planning artefact, not evidence that customers have been interviewed or that every listed capability works in production.

**Primary job to be done:** Find a suitable plant from a trustworthy nearby vendor, understand the price and delivery options, and complete the purchase with confidence.

## Journey

| Stage | Customer goal and likely actions | Likely thoughts / feelings | Hypothesised friction | NIVA opportunity and current touchpoint | What must be validated |
|---|---|---|---|---|---|
| 1. Discover | Searches Google and Google Maps, checks Instagram, visits local nurseries, or asks friends and family. Compares options across sources. | “Which nurseries sell the plant I want? Who is nearby and worth contacting?” Curious, but quickly overwhelmed. | Search is fragmented and time-consuming; nearby vendors may be hard to discover; it may be unclear which vendors are active or genuine; delivery coverage is unknown. | Make relevant plant and vendor discovery easier. Current NIVA touchpoints include the home page, catalogue, search, vendor and location views. | Observe users trying to find a plant. Check whether results are relevant, current, local, and understandable. Validate vendor activity and delivery coverage. |
| 2. Evaluate | Opens vendor and product details; compares price, plant quality, availability, distance, delivery options, and seller reliability. May contact a vendor to confirm details. | “Is this plant healthy and available? Is the price fair? Can this seller deliver to me?” Cautious and uncertain. | Product information may be incomplete or inconsistent; stock and delivery terms may need confirmation; trust is difficult to judge online. | Present clear product and vendor information and make important availability and delivery details easy to understand. Current touchpoints include product/vendor detail, availability and reviews where implemented. | Test whether users can compare options and correctly understand availability, seller information, reviews, and delivery terms. Verify what information is actually populated and maintained. |
| 3. Buy | Adds a plant to cart, signs in if prompted, reviews checkout details, chooses an available payment method, and submits the order. | “Is the total correct? Is delivery available? What happens after I place the order?” Hopeful but concerned about surprises. | Login interruption, unclear total or delivery eligibility, and uncertainty about payment or order confirmation can reduce confidence. | Keep cart and checkout understandable; show supported payment and delivery information before order submission. Current documented flow includes cart, login gate, checkout, and COD. A live payment gateway is not verified as enabled. | Complete end-to-end checkout tests. Verify totals, delivery rules, order creation, confirmation, cancellation, and the actual payment behaviour. |
| 4. Fulfil and receive | Waits for vendor confirmation, follows order status, coordinates delivery if needed, and receives the plant. | “Has the vendor accepted it? Is the order moving? Will the plant arrive in good condition?” Anxiety increases if updates are missing. | Vendor stock may change; status updates may not reflect real progress; handoff, delays, damaged plants, or escalation may be unclear. | Make order status and responsibility clear to the customer and operations team. Current documented touchpoints include vendor order actions and customer tracking; actual operational reliability needs verification. | Run a pilot or controlled UAT. Audit status events against real fulfilment steps, delivery handoff, exception handling, and customer support ownership. |
| 5. Use, grow and return | Places the plant at home, seeks care guidance, may explore garden features or services, and may return for another purchase. | “How do I keep this plant healthy? Can I get help if something goes wrong?” Interested if the experience remains useful. | Care guidance may not match the plant or user's situation; saved garden information may not persist; service availability may be unclear. | Explore useful post-purchase care and service experiences. My Garden, care actions, and service booking are touchpoints to verify; persistence and usefulness are not assumed. | Test whether garden data persists across sessions, whether care guidance is useful, and whether service booking works end to end. |
| 6. Share or participate | May leave a review, interact with community features, or consider borrowing/lending gardening items. | “Is it worth sharing my experience? Can I trust other members?” | Low trust, unclear moderation or safety rules, and demo/local-only actions may limit participation. | Consider trustworthy reviews and community participation only when safety, moderation, and reliable workflows are defined. Some community actions and lending/borrowing are not verified as production-ready. | Validate user demand, moderation responsibilities, privacy/safety expectations, and end-to-end behaviour before treating these as core journeys. |

## Highest-priority experience problems to investigate

These are hypotheses to test, not measured findings:

1. **Fragmented discovery:** customers spend time moving between search, maps, social media, nurseries, and personal recommendations.
2. **Local relevance:** customers cannot quickly tell which vendors are close enough or serve their location.
3. **Trust and freshness:** customers may not know whether a vendor is genuine, active, or has the plant in stock.
4. **Delivery certainty:** customers may discover delivery limitations only after spending time evaluating a vendor or reaching checkout.
5. **Order confidence:** customers need clear confirmation, meaningful status updates, and a known path for resolving fulfilment issues.

## Product opportunity to explore

Prioritise a discovery experience that helps a customer find relevant vendors for their location and understand whether delivery is available. If no vendor delivers to the customer's location, consider showing nearby vendors the customer can contact, with delivery limitations clearly disclosed. This is a proposed product direction, not a claim about current NIVA functionality.

## Service blueprint questions for a pilot

Before a real customer pilot, define who is accountable for:
- Confirming stock and price before order acceptance.
- Communicating delivery coverage, charges, and expected handoff.
- Updating order status when the real-world state changes.
- Handling unavailable items, cancellations, refunds, damaged plants, and customer escalation.

Do not publish service-level promises until operational capacity and ownership are confirmed.

## Research and verification plan

- Conduct task-based usability sessions with target plant buyers; ask them to find and evaluate a plant without coaching.
- Ask participants how they currently discover nurseries and what makes them trust a vendor.
- Observe where they hesitate, switch channels, contact sellers, or abandon the task.
- Test the full purchase and fulfilment flow with controlled test orders.
- Separate observed behaviour, participant feedback, product analytics, and team assumptions in the research notes.

**Evidence limitation:** No customer interviews, usability sessions, or production analytics are represented in this document. Update the hypotheses only when evidence is collected. Current NIVA touchpoints are based on the existing product documentation and require implementation/runtime verification before being described as fully working.

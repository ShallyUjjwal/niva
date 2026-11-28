# UX Requirements

**Owner:** Product design (proposed) · **Audience:** Design, frontend, QA · **Status:** Proposed acceptance baseline · **Version:** 1.0 / 2026-11-24

| ID | Requirement | NIVA application |
|---|---|---|
| UX-01 | Keep price, availability, vendor, serviceability, delivery method and payment status understandable before commitment | Catalogue, cart and checkout |
| UX-02 | Show honest loading, empty, success, error and retry states | Search, orders, service booking, garden history, vendor/admin pages |
| UX-03 | Never imply an order/payment/booking/image was saved if the API/provider failed | Checkout and all write flows |
| UX-04 | Explain why sign-in, location or permissions are requested and preserve user intent on auth gates | Checkout, wishlist, community, booking |
| UX-05 | Use account-derived identity and persisted state for personal areas | My Garden currently violates this expectation with sample identity/local state |
| UX-06 | Support keyboard focus, labels, contrast, screen reader semantics and responsive zoom/reflow | All major customer/vendor/admin journeys; audit evidence absent |
| UX-07 | Distinguish pending, disabled, test and live payment states without ambiguous “paid” language | Checkout/order history |

Validate with task completion and comprehension tests, not visual review alone. Accessibility criteria and issue severity are in [QA Checklist](QA_Checklist.md) and [Bug Framework](Bug_Severity_and_Priority_Framework.md).

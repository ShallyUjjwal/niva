# Product Metrics & KPI Framework — NIVA

**Owner:** Product (proposed) · **Audience:** Product, engineering, operations, analytics · **Status:** Proposed measurement framework; no production baseline supplied · **Version:** 1.0 / 2026-12-10

## 1. Purpose

This framework defines how NIVA could measure whether customers can discover suitable plant vendors, place orders confidently, and receive those orders successfully. It also defines operational guardrails so growth does not hide poor fulfilment or customer experience.

All metrics below are proposed definitions. No actual NIVA performance, adoption, revenue, conversion, or retention results are claimed in this document.

## 2. Product outcome and North Star

**Proposed North Star Metric: Weekly successfully fulfilled orders**

**Definition:** Count of unique customer orders that reach the verified `completed` state during a calendar week.

**Why this metric:** NIVA's core customer value is not merely browsing or placing an order; it is successfully receiving the plant or service ordered. Completed orders connect customer demand with vendor fulfilment.

**Important limitation:** This metric must not be used alone. A rising count can hide cancellations, poor quality, delayed delivery, or unresolved customer issues. Pair it with the guardrail metrics below. Confirm that the `completed` status reflects actual delivery/hand-off before using it as a business KPI.

## 3. KPI tree

| Product outcome | Supporting metric | What it helps answer |
|---|---|---|
| Customers discover relevant supply | Search-to-product-detail rate | Do searches lead to useful product exploration? |
| Customers find serviceable vendors | Serviceability coverage rate | Can customers identify vendors confirmed to serve their location? |
| Customers confidently place orders | Checkout completion rate | Do customers who start checkout successfully place an order? |
| Orders are fulfilled | Order completion rate; cancellation rate | Do placed orders reach completion, and where do they fail? |
| Customers return | Repeat purchase rate; cohort retention | Do customers come back and place another order? |
| Marketplace supply is healthy | Active vendor rate; vendor fulfilment rate | Are vendors active and able to fulfil customer demand? |
| Marketplace economics are understood | GMV, average order value, commission revenue | What transaction value and commission are generated? |

## 4. KPI definitions

| KPI | Proposed definition | Measurement notes |
|---|---|---|
| Weekly successfully fulfilled orders (North Star) | Count of unique orders reaching verified `completed` during the week. | Exclude test, duplicate, cancelled, and refunded orders from the fulfilled count; document partial refunds separately. |
| Search-to-detail rate | Unique search sessions with at least one product-detail view ÷ unique search sessions × 100. | Define a session timeout and count only valid catalogue searches. |
| Serviceability coverage rate | Vendor/product result impressions with confirmed delivery coverage ÷ all vendor/product result impressions where location is known × 100. | Track unknown coverage separately; do not count unknown as serviceable. |
| Add-to-cart rate | Unique product-detail sessions with an add-to-cart action ÷ unique product-detail sessions × 100. | Deduplicate repeated clicks within the same session/product. |
| Checkout completion rate | Unique checkout-started orders that are successfully placed ÷ unique checkout-started attempts × 100. | Define checkout start and successful order creation consistently; exclude retries of the same order. |
| Order completion rate | Unique eligible placed orders reaching verified `completed` ÷ unique eligible placed orders × 100. | Use a defined order cohort and observation window; report pending orders separately. |
| Cancellation rate | Unique placed orders cancelled ÷ unique placed orders × 100. | Segment by customer, vendor, admin/system reason and order stage where available. |
| Vendor fulfilment rate | Unique vendor-accepted orders reaching verified completion ÷ unique vendor-accepted orders × 100. | Define vendor acceptance and completion events; exclude test orders. |
| Active vendor rate | Approved vendors with at least one valid listing and at least one order in the reporting period ÷ approved vendors eligible during that period × 100. | Report the period and eligibility rules; do not confuse registered vendors with active vendors. |
| Repeat purchase rate | Customers with at least two distinct completed orders in the selected period ÷ customers with at least one completed order in the same eligible cohort × 100. | Prefer cohort-based reporting and state the observation window. |
| Average order value (AOV) | Sum of eligible order value ÷ count of eligible placed orders. | State whether cancelled/refunded orders, delivery fees, taxes and discounts are included. Use one consistent convention. |
| Gross merchandise value (GMV) | Sum of the defined merchandise value of eligible placed orders in the period. | Specify treatment of cancellations, refunds, discounts, taxes and delivery fees; GMV is not revenue. |
| Commission revenue | Commission earned on eligible orders under the approved commission policy. | Do not equate ledger entries or payout records with collected cash or recognised revenue without finance confirmation. |

## 5. Funnel measurement

Measure the core customer funnel in this order:

1. Catalogue/search viewed.
2. Search submitted or category browsed.
3. Product detail viewed.
4. Vendor and delivery information viewed or checked.
5. Product added to cart.
6. Checkout started.
7. Order successfully placed.
8. Vendor accepts the order.
9. Order handed over/delivered and verified completed.

For each step, report unique users or sessions reaching the step, conversion from the previous step, and abandonment. Keep customer and vendor funnel views separate. Do not calculate conversion using mixed denominators.

## 6. Event tracking plan

Instrument only events needed to answer defined product questions. Event names below are proposed; verify existing instrumentation before implementation.

| Proposed event | When it fires | Minimum useful properties |
|---|---|---|
| `catalogue_viewed` | Customer opens catalogue or category. | anonymous/session ID, category, timestamp |
| `search_submitted` | Customer submits a catalogue search. | session ID, query category or safely minimised query data, result count |
| `product_viewed` | Customer opens product detail. | product ID, vendor ID, session ID |
| `delivery_coverage_checked` | Delivery eligibility is evaluated. | vendor ID, coarse location/service-area result, coverage state: served / not served / unknown |
| `add_to_cart` | Product is added to cart. | product ID, vendor ID, quantity |
| `checkout_started` | Customer enters checkout. | cart/order attempt ID, item count, payment method offered |
| `order_placed` | Server confirms order creation. | order ID, customer ID or pseudonymous ID, vendor ID, payment method, value and currency |
| `vendor_order_accepted` | Vendor accepts an order. | order ID, vendor ID, timestamp |
| `order_status_changed` | Authorised order status transition persists. | order ID, previous status, new status, actor role |
| `order_completed` | Verified delivery/hand-off is recorded. | order ID, completion timestamp, completion evidence/source |
| `order_cancelled` | Order cancellation persists. | order ID, actor role, standardised reason |
| `repeat_order_placed` | A customer places a later distinct order. | pseudonymous customer ID, order ID, prior completed-order count |

**Tracking principles:** Prefer server-confirmed events for orders, payment, status changes and completion. Make event processing idempotent. Use consistent timestamps and currency. Avoid collecting precise home addresses, personal message contents, or unnecessary personal data in analytics. Apply access controls and retention rules.

## 7. Segmentation

Where data and privacy controls permit, analyse metrics by:

- New versus returning customer.
- Customer location or service area at an appropriately coarse geographic level.
- Vendor and product category.
- COD versus any future verified online payment method.
- Order status and cancellation reason.
- Platform/device type, if captured reliably.

Do not publish small-group results that could identify an individual customer or vendor.

## 8. Guardrail metrics

Review these alongside the North Star:

- Cancellation rate and cancellation reason.
- Refund, complaint, damaged-item and unresolved-support rates.
- Order completion time and overdue/pending orders.
- Vendor stock mismatch and vendor rejection rates.
- Delivery coverage unknown rate.
- Payment verification failures and reconciliation discrepancies if online payments are introduced.
- Authorisation/security incidents and data-quality failures.

A growth experiment should not be considered successful if it materially worsens customer trust, fulfilment reliability, safety, or financial correctness.

## 9. Dashboard and review cadence

**Proposed weekly product dashboard**
- North Star: verified completed orders.
- Funnel: search, detail, cart, checkout, order placed.
- Fulfilment: accepted, completed, cancelled, pending and time-to-completion.
- Marketplace: active vendors, listing availability, coverage served/not served/unknown.
- Customer outcomes: repeat purchase cohorts, complaints and refunds.
- Data quality: missing events, duplicate events, unknown status values.

Review operational health weekly during a pilot. Review retention and cohort trends monthly once sufficient history exists. Set targets only after a trustworthy baseline and pilot capacity are understood.

## 10. Baseline and target-setting plan

1. Confirm event definitions and the source of truth for each event.
2. Verify instrumentation in a test environment using controlled customer and vendor journeys.
3. Reconcile server events against order records and operational evidence.
4. Collect a baseline over a representative pilot period.
5. Set targets with the founder and operational owners based on capacity and customer expectations.
6. Review metric quality and revise definitions when product workflows change.

**No numeric targets are set here** because there is no verified baseline, representative sample, or agreed operating capacity in the evidence available for this document.

## 11. Open decisions

- Does the `completed` order status always mean the customer received the item?
- What is the authoritative source for vendor delivery coverage, and who maintains it?
- What is the standard definition of merchandise value for GMV and AOV?
- What is the approved commission and refund accounting policy?
- Which analytics events already exist, and which require implementation?
- What privacy, consent, retention and access rules apply to product analytics?

**Evidence limitation:** This is a proposed measurement framework, not a report of actual product performance. Populate baselines and targets only from verified production or pilot data. Do not present sample values, assumed conversion rates, or proposed event names as measured facts.

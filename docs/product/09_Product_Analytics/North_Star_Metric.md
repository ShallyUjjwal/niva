# North Star Metric

**Owner:** Product lead (proposed) · **Audience:** Founder, product, operations · **Status:** Candidate metric, not approved · **Version:** 1.0 / 2026-11-24

## Candidate

**Completed local plant orders with acceptable quality/support outcome per period (ME-NS-01).** This links customer value (receiving a suitable plant), vendor value (fulfilled demand) and marketplace value (reliable transactions) more closely than signups, page views, or AI generations.

## Definition proposal

Count distinct eligible non-test orders that reached completed fulfillment during period and were not fully refunded within the agreed attribution window. Report partial refunds separately. Segment by city, vendor, category and payment method. Exclude seeded/demo accounts, canceled/declined orders and any order lacking real fulfillment confirmation.

## Limitations and approval

Current order status may be advanced by actors in the application; status alone may not prove physical delivery. Define fulfillment confirmation and attribution window with operations. Do not use this metric for incentives until fraud, quality, refund and stock guardrails are stable. Founder approval required; no baseline or target is available.

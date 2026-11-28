# Requirements Traceability Matrix

**Owner:** Product operations (proposed) · **Audience:** Product, engineering, QA, leadership · **Status:** Initial mapping; tests not all rerun · **Version:** 1.0 / 2026-11-24

| Business objective | Feature / FR | Story / acceptance | Technical reference | Test / metric |
|---|---|---|---|---|
| BO-01 dependable local commerce | F-MKT-01 / FR-MKT-01; F-ORD-01 / FR-ORD-01; F-ORD-02 / FR-ORD-02 | US-MKT-01 / AC-MKT-01; US-ORD-01 / AC-ORD-01; US-ORD-02 / AC-ORD-02 | TR-MKT-01, TR-ORD-01 | QA-MKT-01, QA-ORD-01/02; ME-MKT-01, ME-ORD-01 |
| BO-02 viable vendor operations | F-VND-01 / FR-VND-01 | US-VND-01 / AC-VND-01 | TR-VND-01, NFR-SEC-01 | QA-VND-01; ME-VND-01 |
| BO-03 gardening utility | F-GDN-01 / FR-GDN-01; F-SRV-01 / FR-SRV-01; F-COM-01 / FR-COM-01 | US-GDN-01 / AC-GDN-01; US-SRV-01 / AC-SRV-01; US-COM-01 / AC-COM-01 | TR-GDN-01; TR-SRV-01 | QA-GDN-01, QA-SRV-01, QA-COM-01; ME-RET-01 |
| BO-04 safe operation | F-FIN-01 / FR-PAY-01; F-ADM-01 / FR-OPS-01 | US-FIN-01 / AC-FIN-01 | TR-FIN-01; NFR-OPS-01, NFR-SEC-01 | QA-FIN-01, QA-ADM-01; ME-OPS-01 |

## Traceability rules

An empty or “future” test link is a known gap, not a pass. API tests, browser tests, acceptance tests against a real provider, and production monitoring evidence are distinct. Metric events are proposed in the analytics plan and are not present merely because IDs are assigned. The [Requirements Traceability Index](../11_Traceability_and_Appendix/Requirements_Traceability_Index.md) keeps open mappings.

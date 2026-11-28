# NIVA Product Management Documentation

**Version:** 1.0 · **Status:** Working baseline · **As of:** 2026-11-24  
**Accountable owner:** Product lead (role; named owner requires founder input)  
**Audience:** Product, design, engineering, QA, operations, leadership

This repository is a working product-management system for NIVA, a local plant marketplace and gardening platform. It records what the current code supports, what remains incomplete, and what still requires customer, market, provider, legal, or founder validation. It is not evidence that a proposed roadmap has been approved or executed.

## Read this first

1. [Feature Status Register](11_Traceability_and_Appendix/Feature_Status_Register.md) is the implementation source of truth for this documentation set.
2. [Evidence and Source Register](11_Traceability_and_Appendix/Evidence_and_Source_Register.md) maps claims to repository files and distinguishes inspection from executed verification.
3. [Product Scope and Boundaries](01_Product_Strategy/Product_Scope_and_Boundaries.md) and [Product Health Report](09_Product_Analytics/Product_Health_Report.md) state current constraints.
4. Proposed objectives, targets, personas, journeys, RICE scores, launch criteria, and business economics are explicitly hypotheses until validated or approved.

## Workstreams

| Folder | Purpose | Key entry point |
|---|---|---|
| [01 Product Strategy](01_Product_Strategy/Product_Vision_and_Strategy.md) | Vision, business context, scope, opportunity and outcomes | Product Vision and Strategy |
| [02 Product Discovery](02_Product_Discovery/User_Research_Plan.md) | Research plan, hypothesized users/JTBD, discovery evidence | User Research Plan |
| [03 Product Requirements](03_Product_Requirements/Product_Requirements_Document_PRD.md) | Product behavior, requirements, stories and acceptance | PRD |
| [04 Technical Documentation](04_Technical_Documentation/System_Architecture_Overview.md) | Current architecture, data, API, integrations and quality attributes | Architecture Overview |
| [05 Product Planning](05_Product_Planning/Product_Roadmap.md) | Proposed sequence, prioritization, dependencies and delivery approach | Product Roadmap |
| [06 Product Execution](06_Product_Execution/Definition_of_Ready_and_Done.md) | Roles, delivery controls, decision and risk management | Definition of Ready and Done |
| [07 UX and Quality](07_UX_and_Quality/Test_Strategy.md) | Information architecture, usability, test and UAT plans | Test Strategy |
| [08 Launch and Growth](08_Launch_and_Growth/Launch_Readiness_Checklist.md) | Launch gates, onboarding, support, rollback and review | Launch Readiness Checklist |
| [09 Product Analytics](09_Product_Analytics/Product_Metrics_Framework.md) | Metrics definitions, instrumentation, funnels and health | Metrics Framework |
| [10 Portfolio and Case Study](10_Portfolio_and_Case_Study/NIVA_Product_Manager_Case_Study.md) | Evidence-bounded narrative and demo guidance | Case Study |
| [11 Traceability and Appendix](11_Traceability_and_Appendix/Master_Document_Index.md) | Cross-document traceability, glossary, assumptions and evidence | Master Index |

## Status vocabulary

**IMPLEMENTED** means supported by current source and, where applicable, a matching test. **PARTIALLY IMPLEMENTED** means material workflow pieces are missing. **MOCKED / DEMO** means sample, local-only, or simulated behavior. **PLANNED** means a proposal, not shipped work. **DISABLED** means deliberately off in the current configuration. **UNVERIFIED** means the repository does not establish that it works in the target environment. **ASSUMPTION** needs research. **REQUIRES FOUNDER INPUT** needs an accountable business decision. **REQUIRES EXTERNAL VALIDATION** needs real customers, market, provider, legal, or financial evidence.

“Implemented” does not mean production-ready. This documentation was derived from the current working tree, not a deployed environment. The workspace contained existing uncommitted changes when inspected; no application source, configuration, or database files were changed to create these documents.

## Identifier scheme

| Prefix | Meaning | Example |
|---|---|---|
| BO | Business objective | BO-01 |
| F | Product feature | F-ORD-01 |
| FR / NFR | Functional / non-functional requirement | FR-ORD-01 / NFR-SEC-01 |
| EPIC / US / AC | Epic / user story / acceptance criterion | EPIC-03 / US-ORD-01 / AC-ORD-01a |
| QA | Test scenario | QA-ORD-01 |
| ME / EVT | Metric / analytics event | ME-ORD-01 / EVT-ORD-01 |
| ADR | Architecture decision record | ADR-01 |

IDs are stable references for planning. They do not imply committed tickets, a release promise, or approved targets. See the [Requirements Traceability Index](11_Traceability_and_Appendix/Requirements_Traceability_Index.md).

# Product Overview

**Owner:** Product lead (proposed) · **Audience:** Cross-functional team · **Status:** Repository-backed baseline · **Version:** 1.0 / 2026-11-24

## What NIVA is

NIVA is a React/Vite customer experience backed by an Express/PostgreSQL API. Its current product model connects customers with plant vendors and offers catalogue discovery, account and shopping workflows, vendor-managed listings, vendor services, community content, neighborhood lend/borrow, and AI garden design. Admin APIs support marketplace management. The implementation is broad, but feature presence does not establish live deployment or operational readiness.

## Users and core workflows

| User | Core workflow | Current evidence/status |
|---|---|---|
| Customer | Discover plants/vendors → cart → COD or configured online payment → track order | API-backed; real payment provider unverified |
| Vendor | Register → pending review → manage store/listings → process orders/services | API-backed; live vendor operations unverified |
| Admin | Review vendors/listings/users, manage catalogue and operations | Role-protected API and admin UI present |
| Community member | Publish, like, comment, lend/borrow and message | Feed and exchange server-backed; some community actions local-only |
| Garden user | Save AI generations and use plant-care dashboard | AI history server-backed; My Garden care state is local/demo |

## Architecture boundary

Frontend and API communicate over `/api`; private image objects are streamed through `/uploads`; Socket.IO shares the API origin. PostgreSQL stores core application records. External providers are optional adapters and need credentials plus acceptance testing. See the [Architecture Overview](../04_Technical_Documentation/System_Architecture_Overview.md) and [Feature Status Register](../11_Traceability_and_Appendix/Feature_Status_Register.md).

## Product maturity

Classify NIVA as **pre-launch, implementation-rich, externally unverified**. Current plans describe a single-origin Render Docker deployment, but no deployment or provisioned cloud resources were verified. Public launch, revenue, adoption, and satisfaction metrics are unknown.

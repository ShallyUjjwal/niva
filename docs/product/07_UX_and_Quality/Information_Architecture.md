# Information Architecture

**Owner:** Product design (proposed) · **Audience:** Design, product, frontend, QA · **Status:** Current route structure; usability unvalidated · **Version:** 1.0 / 2026-11-24

## Customer navigation

Home → Explore/Shop (Plants, Seeds, Pots) → product details/vendor storefront → cart/checkout → Orders/tracking. Services discovery and booking, Community/Inspiration/Exchange, My Garden, profile/account and location are adjacent destinations. Hash routes are mapped in `frontend/src/routes.js` and `ROUTE_MAP.md`.

## Vendor navigation

Vendor entry/login and onboarding → dashboard → products/inventory, orders, enquiries, reviews, analytics, store profile, settings, service listings/bookings, installers and earnings. Vendor views require current vendor role and backend ownership; frontend route guards are not the security boundary.

## Admin navigation

Admin dashboard → vendors, users, orders, categories, listings/community and finance/settlement controls. Backend admin middleware is authoritative. Access should be visibly separated from customer navigation.

## UX validation needs

Validate whether customers can distinguish catalog navigation, local availability, serviceability, delivery vs pickup, COD vs live payment, and product vs service booking. Test mobile layouts, back/forward/deep links, auth gates, empty/error/loading states and keyboard navigation. Current route presence does not establish discoverability or accessibility.

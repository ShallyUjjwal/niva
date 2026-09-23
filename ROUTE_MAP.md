# NIVA Route Map & Information Architecture

> The app uses hash-based URLs (`#/plants`) synced with `GardenContext.activeTab`.
> Hash routing was chosen deliberately: the app is a Vite SPA served statically
> (`vite preview`, any CDN) with no server rewrites — hash URLs give deep links,
> refresh restoration, and browser back/forward with zero server config.
> All existing `setActiveTab()` call sites keep working; the sync layer lives in
> one module (`src/lib/router.js`) + App.jsx.

## CUSTOMER — public marketplace chrome (Navbar + MobileNav + Footer)

| URL | View | Notes |
|---|---|---|
| `#/` | Home | Hero, collections, trending, services, society teasers |
| `#/plants` | Discover Plants (ShopView) | search, filters, categories, sorting |
| `#/plants/:id` | Plant detail | hash param — opens detail modal directly |
| `#/vendors` | Vendor discovery (VendorsListView) | distance/rating/plants sort |
| `#/vendors/:slug` | Vendor storefront (VendorStorefront) | deep-linkable — survives refresh |
| `#/wishlist` | Wishlist (drawer as page context) | |
| `#/cart` | Cart (drawer opens on this route) | |
| `#/checkout` | Checkout modal flow | guarded: requires login |
| `#/orders` | My Orders (MyOrdersView) | guarded: requires login |
| `#/garden` | My Garden dashboard (MyGardenDashboard) | |
| `#/builder` | Garden Builder quiz | |
| `#/gardener` | Gardener services (ServicesView + tracker) | |
| `#/community` | Society hub (CommunityView) | |
| `#/profile` | Profile (modal opens on this route) | guarded |

Hidden legacy tabs (reachable, not in main nav): `#/seeds`, `#/inspo`, `#/explore`, `#/orders` from account menu.

## VENDOR — separate chrome (VendorShell: sidebar desktop / drawer mobile)

| URL | Page | Content |
|---|---|---|
| `#/vendor/login` | Vendor login | "Grow your nursery with NIVA" + register entry |
| `#/vendor/register` | Vendor onboarding | store + account creation |
| `#/vendor` | Dashboard | stats, getting-started, recent orders |
| `#/vendor/products` | Products | list, add/edit/delete, inventory inline |
| `#/vendor/products/new` | Add product | full form + image upload |
| `#/vendor/products/:id/edit` | Edit product | same form |
| `#/vendor/orders` | Orders | accept/decline/advance status |
| `#/vendor/enquiries` | Enquiries | inbox + respond |
| `#/vendor/reviews` | Reviews | read + reply context |
| `#/vendor/analytics` | Analytics | store/product views, conversion stats |
| `#/vendor/store` | My Store | public profile editing, cover/logo upload |
| `#/vendor/settings` | Settings | account, availability flags |

Guard: non-vendor tokens are redirected to `#/vendor/login`.

## ADMIN — separate chrome (AdminShell: sidebar + guard)

| URL | Page |
|---|---|
| `#/admin` | Dashboard (platform stats) |
| `#/admin/vendors` | Vendor approve/suspend/reject |
| `#/admin/users` | User roles |
| `#/admin/orders` | All orders |
| `#/admin/categories` | Category CRUD |
| `#/admin/listings` | Any-listing moderation |

## Auth model

One auth system (JWT in localStorage, role claim), three entry doors:

- Customer: AuthModal (any page) — "Welcome to NIVA"
- Vendor: `#/vendor/login` — "Grow your nursery with NIVA"
- Admin: seeded account; enters Admin portal via account menu or `#/admin` (403 → login prompt)

Backend unchanged: `/api/auth/*`, role checks per route.

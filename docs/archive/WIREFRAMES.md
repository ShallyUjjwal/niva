# NIVA Wireframes — structure only (customer / vendor / admin)

31 screens. Wireframes show information hierarchy and primary actions, not final styling.

---

## CUSTOMER

### 1. Home `#/`
- **Purpose:** orient, then route to discovery
- **Primary action:** Explore Plants
- **Sections (top→bottom):** Hero (value prop + 2 CTAs) → Collections grid → Garden-builder CTA → Trending rail → Inspo teaser → Services teaser → Society teaser
- **Desktop:** centered 1180px column; **Mobile:** same stack, hero CTAs full-width, collections 1-col

### 2. Plant discovery `#/plants`
- **Purpose:** search + filter catalog
- **Primary action:** Add to cart
- **Sections:** Search bar → filter sidebar (desktop) / filter sheet (mobile) → result grid → empty/error states
- **Desktop:** 260px sidebar + 3-col grid; **Mobile:** 1-2 col grid, sidebar collapses into a toggle above results

### 3. Plant details `#/plants/:id` (modal)
- **Purpose:** decide + buy
- **Primary action:** Add to cart / Buy now
- **Sections:** Gallery → name+price+vendor → attributes → vendor mini-card (links to storefront)
- **Mobile:** full-screen sheet

### 4. Vendor discovery `#/vendors`
- **Purpose:** find nearby nurseries
- **Primary action:** View Store
- **Sections:** Location header → search/sort → vendor card grid
- **Mobile:** 1-col cards with distance badge

### 5. Vendor storefront `#/vendors/:slug`
- **Purpose:** browse one nursery
- **Primary action:** Add plant / Message vendor
- **Sections:** Cover → name+rating+hours+contact actions → tags → about → reviews → plant grid
- **Failure modes:** loading spinner; error+retry; "vendor not found"; empty plants state — none blank the page
- **Mobile:** contact actions become icon row

### 6. Wishlist `#/wishlist`
Drawer → list of saved plants, remove, add-to-cart
### 7. Cart `#/cart`
Drawer → line items, qty steppers, stock errors, totals
### 8. Checkout `#/checkout`
Modal steps: 1 address (+ saved addresses) → 2 payment (test mode badge) → 3 confirm
### 9. Orders `#/orders`
List grouped by status, cancel for active, detail expand
### 10. My Garden `#/garden`
My plants + care timeline + watering alerts + badges
### 11. Gardener `#/gardener`
Service cards → booking modal → active booking tracker
### 12. Community `#/community`
Society hub, exchange listings, events
### 13-14. Login / Signup — AuthModal, see Phase 7

---

## VENDOR (sidebar shell — never customer navbar)

### 15. Vendor login `#/vendor/login`
- **Purpose:** business entry door
- **Primary action:** Sign in
- **Sections:** brand block "Grow your nursery with NIVA" → email/password (show/hide) → forgot → login → "create vendor account" link → customer-login link

### 16. Dashboard `#/vendor`
- **Primary action:** Add Plant
- **Sections:** 6 stat cards (views, enquiries, orders, active plants, out-of-stock) → getting-started → recent orders
- **Desktop:** 3-col stat grid; **Mobile:** 2-col, cards stack

### 17-18. Products `#/vendor/products` + form `#/vendor/products/new|:id/edit`
- **Primary action:** Add Product
- **List:** thumb, name, price, stock stepper, availability toggle, edit/delete
- **Form:** name, category, price, stock, size, description, image upload (multipart), attributes

### 19. Inventory — inline in Products (stock stepper per row) — no separate page needed
### 20. Orders `#/vendor/orders`
Table/cards: id, customer, items, total, status → status action buttons (accept → ready → out for delivery → complete; decline)
### 21. Enquiries `#/vendor/enquiries`
Inbox: customer, message, plant ref, time → respond box → mark resolved
### 22. Reviews `#/vendor/reviews`
List: stars, comment, customer, date; rating summary header
### 23. Analytics `#/vendor/analytics`
Stat cards + breakdown (views, enquiries, order requests, conversion %)
### 24. Store `#/vendor/store`
Cover/logo upload, business name, tagline, description, address, hours, delivery/pickup toggles
### 25. Settings `#/vendor/settings`
Account (name, phone), delivery/pickup flags, logout

### Shell layout
- **Desktop:** 240px fixed left sidebar (logo, nav, store status chip, logout); content max 1100px
- **Mobile (<900px):** top bar with hamburger → slide-in drawer; bottom-safe padding

---

## ADMIN (sidebar shell, same pattern as vendor)

### 26. Dashboard `#/admin` — platform stats (GMV, users, vendors, orders by status)
### 27. Vendors `#/admin/vendors` — table + approve/suspend/reject
### 28. Users `#/admin/users` — table + role change
### 29. Orders `#/admin/orders` — all orders, filter by status
### 30. Categories `#/admin/categories` — list + add + delete
### 31. Listings `#/admin/listings` — moderate any plant

---

## Reusable component inventory

| Component | Used by |
|---|---|
| Navbar / MobileMenu (drawer) | customer only |
| VendorShell (sidebar+drawer) | vendor portal |
| AdminShell | admin portal |
| ProductCard | ShopView, storefront, home rails |
| VendorCard | VendorsListView |
| EmptyState / ErrorState (retry) | all async views |
| StatCard | vendor dashboard, analytics, admin |
| DataTable → card list on mobile | vendor orders, admin tables |
| Modal base | AuthModal, ProfileModal, product form, booking, detail modals |

## Design direction
Forest/cream palette (existing tokens: `--color-forest`, `--color-cream`, terracotta accent). Serif display headings, system sans body. No gradients, no glassmorphism; depth via 1px borders + soft shadows. Buttons ≥40px touch target on mobile.

# NIVA — Product Requirements Document

## 1. Product overview

NIVA is a hyperlocal plant and gardening marketplace that connects customers with nearby nurseries. Customers can discover plants and gardening products, place orders, and find gardening services. Nurseries can manage their storefronts, products, inventory, and customer orders. NIVA provides the marketplace rules and operational tools needed to support these interactions.

## 2. Problem statement

Customers often discover and purchase plants through local visits, calls, or informal messaging. They may not know which nearby nurseries have the products they need, whether a nursery serves their location, or what gardening services are available.

Local nurseries, meanwhile, may have limited ways to present their products online, keep inventory information organised, and manage orders from digital customers.

NIVA aims to make local plant shopping easier for customers while giving nurseries a simple way to reach and serve nearby buyers.

## 3. Product goals

- Help customers discover relevant plants and gardening products from nearby nurseries.
- Make product information, pricing, availability, and delivery coverage easier to understand.
- Give customers a straightforward way to place and manage orders.
- Help nurseries manage their storefront, catalogue, inventory, and orders.
- Give NIVA administrators the tools to manage vendors and oversee marketplace activity.
- Build trust through clear marketplace rules and reliable order handling.

## 4. Target users

**Customers:** People who want to buy plants, seeds, pots, and related gardening products from nearby nurseries.

**Nursery vendors:** Local nursery owners or staff who want to list products, manage stock, and fulfil customer orders.

**NIVA administrators:** The team responsible for vendor approval, marketplace content, user management, and operational oversight.

## 5. Proposed solution

NIVA provides a shared marketplace where customers can select their location, browse products and nurseries, add products to a cart, and place orders. Vendors manage their own store information, listings, inventory, and order workflows through a vendor area. Administrators oversee vendor access and marketplace operations.

The initial ordering experience is designed around cash on delivery (COD). Any additional payment method must be introduced as a separately planned capability.

## 6. Product scope

### In scope

- Customer location and society selection.
- Product catalogue for plants, seeds, and pots.
- Product search, filtering, sorting, and detail pages.
- Nursery directory and vendor storefronts.
- Customer accounts, cart, checkout, order history, and order tracking.
- COD order handling and order status management.
- Vendor registration and approval.
- Vendor product, inventory, and order management.
- Gardening service discovery and booking.
- Administrative tools for vendor, user, catalogue, order, and marketplace management.
- Community content and interactions where supported by the agreed launch experience.

### Not included in the initial scope

- Razorpay or other online payment integration.
- AI-powered garden image generation.
- Society-level lending and borrowing.

These are planned for a later product phase and should be specified separately before development.

The scope of a persistent **My Garden** experience needs a product decision before it is treated as a committed requirement.

## 7. Functional requirements

### Customer experience

- Customers should be able to browse the catalogue and nursery directory.
- Customers should be able to select a delivery location and understand whether products or services are available there.
- Product pages should provide the information needed to make a purchase decision, including price and availability.
- Customers should be able to add products to a cart and review their order before placing it.
- Checkout should validate product availability, quantities, delivery details, and order totals.
- Customers should be able to view their orders and understand their current status.
- Customers should be able to use the COD option where it is available.

### Vendor experience

- Vendors should be able to register and submit their store details for review.
- Approved vendors should be able to manage their store profile and product listings.
- Vendors should be able to update product prices and stock availability.
- Vendors should be able to view incoming orders and update them through the supported fulfilment process.
- Vendors should be able to view relevant order and earnings information.

### Administration

- Administrators should be able to review and manage vendor applications.
- Administrators should be able to manage users, products, categories, and marketplace content.
- Administrators should be able to oversee orders and handle supported operational actions.
- Administrative actions should be restricted to authorised roles.

## 8. Non-functional requirements

- **Security:** User data and marketplace operations must be protected by authentication, role-based access, and appropriate server-side validation.
- **Reliability:** Orders, inventory changes, and financial records must be handled consistently and avoid duplicate processing.
- **Usability:** Core customer and vendor workflows should be understandable on desktop and mobile devices.
- **Performance:** Catalogue browsing and key marketplace workflows should respond within acceptable time for normal usage.
- **Privacy:** Personal information should be collected and used only for clear product purposes, with appropriate privacy information provided.
- **Maintainability:** The product should support changes to payment, storage, and other external services without unnecessary changes to core marketplace workflows.

## 9. Success measures

The product should be evaluated using measures such as:

- Number of approved vendors with active product listings.
- Product views and add-to-cart activity.
- Checkout completion rate.
- Number of orders placed and completed.
- Order cancellation and vendor-decline rates.
- Time taken by vendors to accept orders.
- Repeat customer purchase rate.
- Vendor activity and retention.

Targets should be set after reliable baseline data is available. No performance or business outcome should be presented as achieved without measurement.

## 10. Assumptions and constraints

- The initial market is customers and local nurseries in selected Indian cities and residential communities.
- Vendor participation and product availability depend on each vendor maintaining accurate listings and stock.
- Delivery coverage and fulfilment depend on the vendor's operating area and agreed marketplace processes.
- COD is the initial payment approach; online payment integration is outside this phase.
- Customer demand, vendor willingness, pricing, commission, and launch geography require validation.
- Legal policies, customer support, refunds, and vendor settlement processes must be defined for the operating model.

## 11. Future considerations

Razorpay integration, AI garden image generation, and society lending and borrowing may be considered in future phases. Each should have its own discovery, requirements, risks, and acceptance criteria before being added to the delivery scope.

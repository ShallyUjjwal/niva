// Hash-based router sync for NIVA.
// URL is the source of truth: `#/plants`, `#/vendors/<slug>`, `#/vendor/orders`, …
// GardenContext.activeTab stays the single render switch so all existing
// setActiveTab() call sites keep working — this module only mirrors state ↔ URL.
// Hash URLs were chosen deliberately: the SPA is served statically with no
// server rewrites, and hashes give deep links + refresh restore + back/forward.

export const TAB_TO_HASH = {
  home: '#/',
  shop: '#/plants',
  seeds: '#/seeds',
  inspo: '#/inspo',
  builder: '#/builder',
  community: '#/community',
  services: '#/gardener',
  'my-garden': '#/garden',
  explore: '#/explore',
  orders: '#/orders',
  profile: '#/profile',
  wishlist: '#/wishlist',
  cart: '#/cart',
  checkout: '#/checkout',
  // Legal pages, linked from the footer.
  privacy: '#/privacy',
  cookies: '#/cookies',
  admin: '#/admin',
  vendors: '#/vendors',
  'vendor-store': '#/vendor-store', // fallback; canonical form is #/vendors/:slug
  'vendor-portal': '#/vendor',
  'plant-detail': null, // canonical form is #/plants/:id — never written generically
};

const HASH_TO_TAB = Object.fromEntries(
  Object.entries(TAB_TO_HASH)
    .filter(([, hash]) => typeof hash === 'string') // plant-detail has no generic hash
    .map(([tab, hash]) => [hash.replace(/^#\/?/, ''), tab]),
);

export function hashToRoute() {
  const raw = (window.location.hash || '#/').replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean);
  if (parts.length === 0) return { tab: 'home', param: null };

  const [seg, param] = parts;

  // Plant deep link → open detail modal (no tab change).
  if (seg === 'plants' && param) return { tab: null, param, plantId: param };
  // Tracking detail pages, rendered inside My Orders (same tab, different view):
  //   #/orders/<orderId>      → product order tracking
  //   #/bookings/<bookingId>  → service booking tracking
  if (seg === 'orders' && param) return { tab: 'orders', param, orderId: param };
  if (seg === 'bookings' && param) return { tab: 'orders', param, bookingId: param };
  // Vendor storefront deep link.
  if (seg === 'vendors' && param) return { tab: 'vendor-store', param: decodeURIComponent(param) };
  // Vendor portal sub-pages: login, register, orders, products, enquiries, …
  if (seg === 'vendor') return { tab: 'vendor-portal', param: param || null, vendorPage: param || null };
  // Admin sub-pages.
  if (seg === 'admin') return { tab: 'admin', param: param || null, adminPage: param || 'overview' };

  // Customer auth deep links open the shared AuthModal in the right mode.
  if (seg === 'login') return { tab: null, authModal: 'login' };
  if (seg === 'signup') return { tab: null, authModal: 'signup' };

  if (seg in HASH_TO_TAB) return { tab: HASH_TO_TAB[seg], param: null };
  return { tab: 'home', param: null };
}

// Calls onRoute(currentRoute) immediately, then on every back/forward/manual edit.
// While a route is being applied, state→URL write-backs are suppressed so
// specific URLs like #/vendor/orders or #/vendors/<slug> are never stomped
// by their generic tab hash.
let applying = false;
export function routerIsApplying() { return applying; }

export function installRouter(onRoute) {
  const apply = () => {
    applying = true;
    try { onRoute(hashToRoute()); } finally { applying = false; }
  };
  apply();
  window.addEventListener('hashchange', apply);
  return () => window.removeEventListener('hashchange', apply);
}

export function navigateToHash(hash) {
  if (window.location.hash !== hash) window.location.hash = hash;
}

export function vendorSlugFromHash() {
  const m = (window.location.hash || '').match(/^#\/vendors\/([^/?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function vendorPageFromHash() {
  const m = (window.location.hash || '').match(/^#\/vendor\/([^/]+)/);
  return m ? m[1] : null;
}

// Tracking ids straight from the URL — used by My Orders to decide whether it
// renders the list or a tracking page (deep links and back/forward included).
export function orderIdFromHash() {
  const m = (window.location.hash || '').match(/^#\/orders\/([^/?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function bookingIdFromHash() {
  const m = (window.location.hash || '').match(/^#\/bookings\/([^/?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function plantIdFromHash() {
  const m = (window.location.hash || '').match(/^#\/plants\/([^/?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

// Which vendor portal pages are addressable via #/vendor/<page>.
// 'login' and 'register' are the unauthenticated entry doors.
export const VENDOR_PAGES = new Set([
  'login', 'register', 'dashboard', 'products', 'orders',
  'enquiries', 'reviews', 'analytics', 'store', 'settings', 'installers',
  'services', 'show-your-work', 'earnings',
]);

// Canonical hash for a vendor page (used when navigating from the sidebar).
export function vendorPageHash(page) {
  return page === 'dashboard' ? '#/vendor' : `#/vendor/${page}`;
}

// Which admin pages are addressable via #/admin/<page>.
export const ADMIN_PAGES = new Set([
  'overview', 'vendors', 'users', 'orders', 'listings', 'categories',
  'community', 'payments', 'settlements', 'settings', 'login',
]);

// Canonical hash for an admin page.
export function adminPageHash(page) {
  return page === 'overview' ? '#/admin' : `#/admin/${page}`;
}

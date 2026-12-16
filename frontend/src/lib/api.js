// =====================================================================
// NIVA REST API client — talks to the Express + Postgres backend in
// backend/ (default http://localhost:4000, proxied in dev via vite).
//
// Auth: JWT stored in localStorage; sent as Bearer token. Session is
// restored on page load via GET /api/auth/me.
// =====================================================================

// Every API call in the app must build on this base, not on a bare relative
// path: in split-origin deployments (Vercel SPA + Render API) a relative
// `/api` request would hit the static host.
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const BASE = API_BASE;

// Stored image references are deliberately relative (`/uploads/<key>`) so the
// same database works for both single-origin and split-origin deployments.
// In split-origin mode the SPA is on Vercel, so those refs must be resolved
// against the API origin before they reach <img>/download URLs.
export function assetUrl(url) {
  if (typeof url !== 'string' || !url) return url;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) return url;
  if (url.startsWith('/uploads/')) return `${BASE.replace(/\/$/, '')}${url}`;
  return url;
}

let authToken = localStorage.getItem('niva_token') || null;
let currentUser = null;

// Notified when an authenticated request fails with 401 (expired/revoked
// session) so the app can drop to a logged-out state instead of leaving a
// stale signed-in UI behind. Registered by GardenContext on mount.
let onAuthLost = null;
export function setOnAuthLost(cb) { onAuthLost = cb; }

export function getToken() { return authToken; }

export function setToken(token) {
  authToken = token;
  if (token) localStorage.setItem('niva_token', token);
  else localStorage.removeItem('niva_token');
}

export function setCurrentUser(u) { currentUser = u; }
export function getCachedUser() { return currentUser; }

async function request(path, { method = 'GET', body, isForm = false, auth = false } = {}) {
  const headers = {};
  if (!isForm && body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && authToken) headers.Authorization = `Bearer ${authToken}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : (isForm ? body : JSON.stringify(body)),
  });

  let data = null;
  try { data = await res.json(); } catch { /* non-JSON (e.g. 204) */ }

  if (!res.ok) {
    // A rejected token means the session is stale — clear it so the UI
    // treats the user as logged out instead of failing every request.
    // Only for requests that actually presented the token — a failed login
    // attempt also 401s and must not sign an existing session out.
    if (res.status === 401 && auth && authToken) {
      setToken(null);
      currentUser = null;
      if (typeof onAuthLost === 'function') {
        try { onAuthLost(); } catch { /* listener error must not mask the request error */ }
      }
    }
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    // Machine-readable detail some callers act on — e.g. an ambiguous catalog
    // slug answers 409 with the listings to choose from (see getPlant).
    err.code = data?.code;
    err.candidates = data?.candidates;
    // Full response body for callers that need structured detail the message
    // cannot carry (e.g. the open orders that block archiving a listing).
    err.details = data;
    throw err;
  }
  return data;
}

const get = (path, auth = false) => request(path, { auth });
const post = (path, body, auth = true) => request(path, { method: 'POST', body, auth });
const patch = (path, body, auth = true) => request(path, { method: 'PATCH', body, auth });
const del = (path, auth = true) => request(path, { method: 'DELETE', auth });

// ---------------------------------------------------------------------
// AUTH
// ---------------------------------------------------------------------
export async function signup(payload) {
  const data = await request('/api/auth/signup', { method: 'POST', body: payload });
  setToken(data.token);
  currentUser = data.user;
  return data;
}

export async function login(email, password) {
  const data = await request('/api/auth/login', { method: 'POST', body: { email, password } });
  setToken(data.token);
  currentUser = data.user;
  return data;
}

export async function restoreSession() {
  if (!authToken) return null;
  try {
    currentUser = await get('/api/auth/me', true);
    return currentUser;
  } catch {
    setToken(null);
    currentUser = null;
    return null;
  }
}

export function logout() {
  setToken(null);
  currentUser = null;
}

export const fetchMe = () => get('/api/auth/me', true);
export async function updateMe(updates) {
  const data = await patch('/api/auth/me', updates);
  // A password change revokes every older token and returns a replacement; keep
  // this browser signed in with the new one (other sessions are now invalid).
  if (data?.token) setToken(data.token);
  return data;
}
export const logoutAll = () => post('/api/auth/logout-all', {});
export const verifyEmail = (token) => request('/api/auth/verify-email', { method: 'POST', body: { token } });
export const resendVerification = () => post('/api/auth/resend-verification', {});
export const forgotPassword = (email) => request('/api/auth/forgot-password', { method: 'POST', body: { email } });
export const resetPassword = (token, password) => request('/api/auth/reset-password', { method: 'POST', body: { token, password } });

// ---------------------------------------------------------------------
// AI PLANT ASSISTANT — open to guests; the token (if any) only selects the
// rate-limit bucket. history is [{role:'user'|'assistant', content}].
// ---------------------------------------------------------------------
export const askAssistant = (message, history = [], context = null) =>
  post('/api/assistant/chat', { message, history, ...(context ? { context } : {}) }, true);

// ---------------------------------------------------------------------
// PLANTS (public browse)
// ---------------------------------------------------------------------
export async function browsePlants(params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, v);
  }
  const query = qs.toString();
  return get(`/api/plants${query ? `?${query}` : ''}`);
}

export async function getPlant(id) {
  return get(`/api/plants/${id}`);
}

// Slug → listing index for the whole catalog, fetched once per session.
//
// The catalog is multi-vendor: one slug can belong to several listings. A slug
// that matches exactly one listing maps to that row; a slug that matches more
// than one maps to `{ ambiguous: true, candidates }`. Callers must treat the
// ambiguous case as NOT directly orderable — adding it to a cart by slug is
// what the backend now refuses (409), because the price, stock and vendor
// would otherwise be chosen arbitrarily.
let slugIndexPromise = null;
export function getPlantSlugIndex() {
  if (!slugIndexPromise) {
    slugIndexPromise = browsePlants({ pageSize: 60 }).then(res => {
      const bySlug = new Map();
      for (const r of res.plants || []) {
        if (!r.slug) continue;
        if (!bySlug.has(r.slug)) bySlug.set(r.slug, []);
        bySlug.get(r.slug).push(r);
      }
      const index = new Map();
      for (const [slug, rows] of bySlug) {
        index.set(slug, rows.length === 1 ? rows[0] : { ambiguous: true, candidates: rows });
      }
      return index;
    }).catch(err => { slugIndexPromise = null; throw err; });
  }
  return slugIndexPromise;
}

// ---------------------------------------------------------------------
// LOCATIONS — real societies/cities from the database (Phase 3: the
// location selector is honest; nothing here is simulated client-side).
// ---------------------------------------------------------------------
export const searchSocieties = (q = '') =>
  get(`/api/locations/societies${q ? `?q=${encodeURIComponent(q)}` : ''}`);
export const getCities = () => get('/api/locations/cities');
export const getNearestSociety = (lat, lng, radiusKm = 25) =>
  get(`/api/locations/nearest?lat=${lat}&lng=${lng}&radiusKm=${radiusKm}`);

// ---------------------------------------------------------------------
// SERVICE COVERAGE & WAITLIST
// The areas our approved vendors can actually reach, and the signup for
// everywhere else. Kept together because they answer the same question:
// "can this customer be served?" — coverage says no, the waitlist takes
// the details instead of the customer hitting a dead end.
// ---------------------------------------------------------------------
export const getServiceCoverage = () => get('/api/services/coverage');

// Public on purpose: the people we cannot serve are the least likely to
// have an account, so this must never require one (auth:false also keeps a
// failed signup from clearing a signed-in user's session).
export const joinWaitlist = (payload) => post('/api/waitlist', payload, false);

// Normalise a societies-table row into the shape the UI consumes.
// dbId feeds orders.delivery_society_id; coords keeps the legacy
// "28.5355° N, 77.3910° E" string some consumers still parse.
export function societyShape(s) {
  if (!s) return null;
  return {
    id: s.id,
    dbId: s.id,
    name: s.name,
    city: s.city,
    citySlug: s.citySlug,
    state: s.state,
    latitude: s.latitude,
    longitude: s.longitude,
    ...(s.distanceKm != null ? { distanceKm: s.distanceKm } : {}),
    ...(s.latitude != null && s.longitude != null
      ? { coords: `${s.latitude}° N, ${s.longitude}° E` }
      : {}),
  };
}

// City object derived from a society row (same shape setCurrentCity takes).
export function cityFromSociety(s) {
  if (!s) return null;
  return {
    id: s.citySlug || 'city',
    name: s.city,
    state: s.state,
    ...(s.latitude != null && s.longitude != null
      ? { coords: `${s.latitude}° N, ${s.longitude}° E` }
      : {}),
  };
}

// ---------------------------------------------------------------------
// CART (server-persisted for logged-in customers)
// ---------------------------------------------------------------------
export const getCart = () => get('/api/account/cart', true);
export const addCartItem = (plantId, quantity = 1) => post('/api/account/cart/items', { plantId, quantity });
export const setCartItemQty = (plantId, quantity) => patch(`/api/account/cart/items/${plantId}`, { quantity });
export const removeCartItem = (plantId) => del(`/api/account/cart/items/${plantId}`);

// ---------------------------------------------------------------------
// WISHLIST
// ---------------------------------------------------------------------
export const getWishlist = () => get('/api/account/wishlist', true);
export const clearWishlistServer = () => del('/api/account/wishlist');
export const getWishlistIds = () => get('/api/account/wishlist/ids', true);
export const toggleWishlist = (plantId) => post(`/api/account/wishlist/${plantId}`, {});

// ---------------------------------------------------------------------
// ADDRESSES
// ---------------------------------------------------------------------
export const getAddresses = () => get('/api/account/addresses', true);
export const addAddress = (payload) => post('/api/account/addresses', payload);
export const deleteAddress = (id) => del(`/api/account/addresses/${id}`);

// ---------------------------------------------------------------------
// ORDERS
// ---------------------------------------------------------------------
export const placeOrder = (payload) => post('/api/orders', payload);
// Server-priced checkout totals (same rules the order will be created with).
export const quoteOrder = (payload) => post('/api/orders/quote', payload);
// Order history, newest first. Optional { limit, offset } for load-more.
export const getMyOrders = ({ limit, offset } = {}) => {
  const qs = new URLSearchParams();
  if (limit != null) qs.set('limit', String(limit));
  if (offset != null) qs.set('offset', String(offset));
  const query = qs.toString();
  return get(`/api/orders/mine${query ? `?${query}` : ''}`, true);
};
export const getVendorOrders = () => get('/api/orders/vendor', true);
export const getVendorEarnings = () => get('/api/vendors/me/earnings', true);
export const getVendorPayouts = () => get('/api/vendors/me/payouts', true);
export const getOrder = (id) => get(`/api/orders/${id}`, true);
export const updateOrderStatus = (id, status) => patch(`/api/orders/${id}/status`, { status });
export const startOrderPayment = (id, callbackUrl) => post(`/api/orders/${id}/payment`, callbackUrl ? { callbackUrl } : {});
export const simulateDemoPayment = (id, outcome) => post(`/api/orders/${id}/payment/demo`, { outcome });
export const getOrderPayment = (id) => get(`/api/orders/${id}/payment`, true);
export const verifyOrderPayment = (id) => post(`/api/orders/${id}/payment/verify`, {});
export const getPaymentConfig = () => get('/api/orders/config');

// ---------------------------------------------------------------------
// ENQUIRIES & REVIEWS
// ---------------------------------------------------------------------
export const sendEnquiry = (payload) => post('/api/enquiries', payload);
export const respondToEnquiry = (id, payload) => patch(`/api/enquiries/${id}`, payload);
export const getVendorEnquiries = (slug) => get(`/api/vendors/${slug}/enquiries`, true);
export const postReview = (payload) => post('/api/reviews', payload);
export const getVendorReviews = (slug) => get(`/api/reviews/vendor/${slug}`);

// ---------------------------------------------------------------------
// COMMUNITY (public feed; writes require auth)
// ---------------------------------------------------------------------
export const getCommunityPosts = (kind) =>
  get(`/api/community${kind ? `?kind=${encodeURIComponent(kind)}` : ''}`);
export const createCommunityPost = (payload) => post('/api/community', payload);
export const likeCommunityPost = (id) => post(`/api/community/${id}/like`, {});
export const commentOnCommunityPost = (id, text) => post(`/api/community/${id}/comments`, { text });
export const deleteCommunityPost = (id) => del(`/api/community/${id}`);
// ---------------------------------------------------------------------
// LEND & BORROW — the neighbour exchange (listings, requests, DMs).
// All of it is server state: listings are scoped to the society the app
// claims, requests carry the owner's accept/decline, and conversations
// are only ever returned to their two participants.
// ---------------------------------------------------------------------
export const getLendListings = ({ societyId, filter } = {}) => {
  const qs = new URLSearchParams();
  if (societyId) qs.set('societyId', societyId);
  if (filter) qs.set('filter', filter);
  const query = qs.toString();
  return get(`/api/lend/listings${query ? `?${query}` : ''}`, true);
};
export const createLendListing = (payload) => post('/api/lend/listings', payload);
export const updateLendListing = (id, payload) => patch(`/api/lend/listings/${id}`, payload);
export const deleteLendListing = (id) => del(`/api/lend/listings/${id}`);
export const requestLendItem = (id, message) =>
  post(`/api/lend/listings/${id}/requests`, { message });
export const getLendRequests = (role = 'incoming') =>
  get(`/api/lend/requests?role=${role === 'outgoing' ? 'outgoing' : 'incoming'}`, true);
export const acceptLendRequest = (id) => post(`/api/lend/requests/${id}/accept`, {});
export const declineLendRequest = (id) => post(`/api/lend/requests/${id}/decline`, {});
export const cancelLendRequest = (id) => post(`/api/lend/requests/${id}/cancel`, {});
export const getConversations = () => get('/api/lend/conversations', true);
export const getMessages = (conversationId, since) =>
  get(`/api/lend/conversations/${conversationId}/messages${since ? `?since=${encodeURIComponent(since)}` : ''}`, true);
export const sendLendMessage = (conversationId, body) =>
  post(`/api/lend/conversations/${conversationId}/messages`, { body });

// Reviews tied to a specific plant listing (full-screen detail page).
export const getPlantReviews = (plantId) => get(`/api/reviews/plant/${plantId}`);
// Installation staff associated with a vendor's store. Service staff follow
// the vendor's service coverage, so the selected location can filter them.
export const getVendorInstallers = (slug, { societyId = null } = {}) =>
  get(`/api/vendors/${slug}/installers${societyId ? `?societyId=${encodeURIComponent(societyId)}` : ''}`);

// ---------------------------------------------------------------------
// CATEGORIES
// ---------------------------------------------------------------------
export const getCategories = () => get('/api/categories');

// ---------------------------------------------------------------------
// ADMIN (role enforced server-side; hidden in UI for non-admins)
// ---------------------------------------------------------------------
export const adminGetStats = () => get('/api/admin/stats', true);
export const adminGetVendors = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const query = qs.toString();
  return get(`/api/admin/vendors${query ? `?${query}` : ''}`, true);
};
export const adminGetOrders = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const query = qs.toString();
  return get(`/api/admin/orders${query ? `?${query}` : ''}`, true);
};
export const adminGetUsers = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const query = qs.toString();
  return get(`/api/admin/users${query ? `?${query}` : ''}`, true);
};
export const adminSetUserRole = (id, role) => patch(`/api/admin/users/${id}/role`, { role });
export const adminGetCommunity = () => get('/api/admin/community', true);
export const adminModerateCommunityPost = (id, status) => post(`/api/admin/community/${id}/moderate`, { status });
export const adminSetVendorStatus = (slug, status) => patch(`/api/admin/vendors/${slug}/status`, { status });
export const adminSetVendorCommission = (slug, commissionRate) => patch(`/api/admin/vendors/${slug}/commission`, { commissionRate });
export const adminGetSettlements = () => get('/api/admin/settlements', true);
export const adminCreatePayout = (vendorId, notes) => post('/api/admin/settlements/payouts', { vendorId, notes });
export const adminSetPayoutStatus = (id, status) => patch(`/api/admin/settlements/payouts/${id}`, { status });
export const adminGetPayments = () => get('/api/admin/payments', true);
export const adminRefundPayment = (id, amount, reason) => post(`/api/admin/payments/${id}/refund`, { amount, reason });
// Archival, not deletion: the legacy DELETE route is an archive alias and the
// listing (with its images, reviews and order links) is kept.
export const adminDeletePlant = (id) => del(`/api/admin/plants/${id}`);
export const adminArchivePlant = (id, payload = {}) => post(`/api/admin/plants/${id}/archive`, payload);
export const adminRestorePlant = (id) => post(`/api/admin/plants/${id}/restore`, {});
export const adminGetCategories = () => get('/api/admin/categories', true);
export const adminCreateCategory = (payload) => post('/api/admin/categories', payload);
export const adminUpdateCategory = (id, payload) => patch(`/api/admin/categories/${id}`, payload);
export const adminDeleteCategory = (id) => del(`/api/admin/categories/${id}`);
export const adminGetOrder = (id) => get(`/api/admin/orders/${id}`, true);
export const adminGetPlants = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const query = qs.toString();
  return get(`/api/admin/plants${query ? `?${query}` : ''}`, true);
};
export const adminCreatePlant = (payload) => post('/api/admin/plants', payload);
export const adminUpdatePlant = (id, payload) => patch(`/api/admin/plants/${id}`, payload);

// ---------------------------------------------------------------------
// IMAGE UPLOAD (multipart helper for vendor plant images)
// ---------------------------------------------------------------------
export async function uploadImage(file) {
  const form = new FormData();
  form.append('image', file);
  const res = await fetch(`${BASE}/api/uploads/plant`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Image upload failed.');
  return data; // { ok, url }
}

export async function uploadVendorImage(file, kind = 'cover') {
  const form = new FormData();
  form.append('image', file);
  const res = await fetch(`${BASE}/api/vendors/me/${kind}-image`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Image upload failed.');
  return data; // { ok, url }
}

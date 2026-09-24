// =====================================================================
// NIVA REST API client — talks to the Express + Postgres backend in
// backend/ (default http://localhost:4000, proxied in dev via vite).
//
// Auth: JWT stored in localStorage; sent as Bearer token. Session is
// restored on page load via GET /api/auth/me.
// =====================================================================

const BASE = import.meta.env.VITE_API_URL || '';

let authToken = localStorage.getItem('niva_token') || null;
let currentUser = null;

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
    if (res.status === 401 && authToken) {
      setToken(null);
      currentUser = null;
    }
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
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
export const updateMe = (updates) => patch('/api/auth/me', updates);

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
export const getMyOrders = () => get('/api/orders/mine', true);
export const getVendorOrders = () => get('/api/orders/vendor', true);
export const getOrder = (id) => get(`/api/orders/${id}`, true);
export const updateOrderStatus = (id, status) => patch(`/api/orders/${id}/status`, { status });
export const payOrder = (id) => post(`/api/orders/${id}/pay`, {});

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
// Reviews tied to a specific plant listing (full-screen detail page).
export const getPlantReviews = (plantId) => get(`/api/reviews/plant/${plantId}`);
// Installation staff associated with a vendor's store.
export const getVendorInstallers = (slug) => get(`/api/vendors/${slug}/installers`);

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
export const adminDeletePlant = (id) => del(`/api/admin/plants/${id}`);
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

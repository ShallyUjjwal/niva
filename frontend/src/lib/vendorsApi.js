// =====================================================================
// Vendor marketplace API — now backed by the self-hosted NIVA REST API
// (backend/ — Express + Postgres). Same exported function names and UI
// shapes as the earlier Supabase-backed version, so the vendor
// components need no changes.
//
// Vendors must log in (real JWT auth via src/lib/api.js). Data shape
// mappers convert snake_case API rows to the camelCase UI contract.
// =====================================================================

import * as api from './api';

// Default search origin (Noida) used when no real location is passed —
// keeps "nearby" queries meaningful even before real geolocation exists.
const DEFAULT_ORIGIN = { lat: 28.5355, lng: 77.3910 };

const AVAILABILITY_FROM_DB = { in_stock: 'In Stock', low_stock: 'Low Stock', out_of_stock: 'Out of Stock' };

// ---------------------------------------------------------------------
// Row mappers (API JSON → UI shape)
// ---------------------------------------------------------------------
// opening_hours is stored as JSONB {mon:{open,close,closed},…}; the UI renders
// it as a single friendly string like "9:00 AM – 8:00 PM".
function formatOpeningHours(oh) {
  if (!oh) return undefined;
  if (typeof oh === 'string') return oh;
  if (typeof oh !== 'object') return undefined;
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const open = days.map(d => oh[d]).filter(Boolean).filter(x => !x.closed && x.open && x.close);
  if (!open.length) return 'By appointment';
  const to12 = t => {
    const [h, m] = String(t).split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ampm}`;
  };
  const earliest = open.map(x => x.open).sort()[0];
  const latest = open.map(x => x.close).sort().reverse()[0];
  return `${to12(earliest)} – ${to12(latest)}`;
}

export function mapVendorRow(row) {
  return {
    id: row.slug,
    dbId: row.id,
    slug: row.slug,
    businessName: row.business_name ?? row.businessName,
    ownerName: row.owner_name,
    tagline: row.tagline,
    description: row.description,
    phone: row.phone,
    whatsapp: row.whatsapp,
    address: row.address,
    area: row.area,
    city: row.city,
    pincode: row.pincode,
    latitude: row.latitude,
    longitude: row.longitude,
    distanceKm: row.distance_km,
    isOpenNow: row.is_open ?? true,
    openingHours: formatOpeningHours(row.opening_hours ?? row.openingHours),
    verified: row.verification_status === 'approved',
    verificationStatus: row.verification_status,
    rating: Number(row.rating ?? 0),
    reviewsCount: row.reviews_count ?? row.reviewsCount ?? 0,
    deliveryAvailable: row.delivery_available ?? row.deliveryAvailable,
    pickupAvailable: row.pickup_available ?? row.pickupAvailable,
    // Services marketplace (§11/§2): what the vendor offers + cached service badges
    offeringType: row.offering_type ?? row.offeringType ?? 'products',
    serviceTags: row.service_tags ?? row.serviceTags ?? [],
    coverImage: row.cover_image_url ?? row.coverImage,
    logoImage: row.logo_image_url ?? row.logoImage,
    tags: row.tags ?? [],
    plantsListed: row.plants_listed ?? row.plantsListed,
    // Present on location-aware discovery/storefront responses. Null means
    // the request had no selected location (unfiltered browsing).
    serviceability: row.serviceability ?? null,
    serviceAreas: row.serviceAreas ?? row.service_areas ?? row.areas ?? [],
  };
}

export function mapPlantRow(row) {
  const attrs = row.attributes || {};
  const images = row.images || [];
  const imageUrl = row.image
    || images.find(i => i.isPrimary)?.url
    || images[0]?.url
    || null;
  return {
    id: row.id,
    vendorId: row.vendor_id ?? row.vendorId,
    vendorSlug: row.vendor_slug ?? row.vendorSlug,
    vendorName: row.business_name ?? row.vendorName,
    name: row.name,
    slug: row.slug,
    category: row.category_slug ?? row.categorySlug ?? null,
    categoryName: row.category_name ?? row.categoryName ?? null,
    description: row.description,
    price: row.price,
    vendorPrice: row.price,
    originalPrice: row.compare_at_price ?? row.compareAtPrice ?? null,
    availability: AVAILABILITY_FROM_DB[row.availability] ?? row.availability,
    quantity: row.quantity,
    image: imageUrl,
    images: images.map(i => i.url ?? i),
    light: row.light_requirement ?? row.light,
    water: row.watering_requirement ?? row.water,
    difficulty: row.difficulty,
    size: row.size,
    rating: Number(row.rating ?? 0),
    reviewsCount: row.reviews_count ?? row.reviewsCount ?? 0,
    isCustom: true,
    ...attrs,
  };
}

// =======================================================================
// PUBLIC — vendors
// =======================================================================

export async function getAllVendors({ lat, lng, radiusKm = 50, search = null, societyId = null } = {}) {
  try {
    const origin = (lat != null && lng != null) ? { lat, lng } : DEFAULT_ORIGIN;
    const qs = new URLSearchParams({
      lat: String(origin.lat),
      lng: String(origin.lng),
      radiusKm: String(radiusKm),
    });
    if (search) qs.set('search', search);
    if (societyId) qs.set('societyId', societyId);
    const rows = await fetch(`${api.API_BASE}/api/vendors?${qs}`).then(r => {
      if (!r.ok) throw new Error('Failed to load vendors');
      return r.json();
    });
    return rows.map(mapVendorRow);
  } catch {
    // Never substitute demo vendors: a misconfigured API origin used to render
    // a convincing list of stores that do not exist. The view shows its own
    // error state instead.
    throw new Error('Could not load nurseries. Check your connection and try again.');
  }
}

export async function getVendorById(vendorSlug, { societyId = null } = {}) {
  try {
    const qs = new URLSearchParams();
    if (societyId) qs.set('societyId', societyId);
    const suffix = qs.toString() ? `?${qs}` : '';
    const res = await fetch(`${api.API_BASE}/api/vendors/${encodeURIComponent(vendorSlug)}${suffix}`);
    if (res.status === 404) return null;
    if (res.status === 409) {
      // Real store, outside the selected location. The view renders a
      // location message (not a fake empty storefront).
      const data = await res.json().catch(() => ({}));
      const err = new Error(data?.error || 'This store doesn’t currently serve your selected location.');
      err.status = 409;
      err.code = data?.code || 'OUT_OF_AREA';
      err.serviceability = data?.serviceability || null;
      throw err;
    }
    if (!res.ok) throw new Error('Failed to load vendor');
    return mapVendorRow(await res.json());
  } catch (err) {
    if (err?.code === 'OUT_OF_AREA') throw err;
    // No mock storefront on error — see getAllVendors above.
    throw new Error('Could not load this store. Check your connection and try again.');
  }
}

export async function getVendorOwnListings(vendorSlug, { societyId = null } = {}) {
  try {
    const qs = new URLSearchParams();
    if (societyId) qs.set('societyId', societyId);
    const suffix = qs.toString() ? `?${qs}` : '';
    const res = await fetch(`${api.API_BASE}/api/vendors/${encodeURIComponent(vendorSlug)}/plants${suffix}`);
    if (!res.ok) throw new Error('Failed to load listings');
    const rows = await res.json();
    return rows.map(mapPlantRow);
  } catch {
    // No mock listings on error — an empty/failed list is honest, fake plants are not.
    throw new Error('Could not load this store\u2019s plants.');
  }
}

// =======================================================================
// INSTALLERS — installation staff associated with a vendor's store
// =======================================================================

export async function getVendorInstallers(vendorSlug, { societyId = null } = {}) {
  const qs = societyId ? `?societyId=${encodeURIComponent(societyId)}` : '';
  const res = await fetch(`${api.API_BASE}/api/vendors/${encodeURIComponent(vendorSlug)}/installers${qs}`);
  if (!res.ok) throw new Error('Failed to load installers.');
  return res.json();
}

export async function getMyInstallers() {
  return fetchWithAuth('/api/my-installers/mine');
}

export async function addInstaller(data) {
  return fetchWithAuth('/api/my-installers', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateInstaller(id, updates) {
  return fetchWithAuth(`/api/my-installers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function deleteInstaller(id) {
  return fetchWithAuth(`/api/my-installers/${id}`, { method: 'DELETE' });
}

// =======================================================================
// AUTH / SESSION (real JWT — see src/lib/api.js)
// =======================================================================

export async function getVendorSession() {
  const user = api.getCachedUser() || await api.restoreSession();
  if (!user || user.role !== 'vendor') return null;
  try {
    return await fetchWithAuth('/api/vendors/me');
  } catch (err) {
    // 403/404 = no vendor profile for this user — not a network failure.
    console.warn('[NIVA] vendor session check:', err.message);
    return null;
  }
}

export async function vendorLogin(email, password) {
  try {
    const { user } = await api.login(email, password);
    if (user.role !== 'vendor') {
      api.logout();
      return { success: false, error: 'This account is not a vendor account.' };
      }
    const vendor = await fetchWithAuth('/api/vendors/me');
    return { success: true, vendor };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function vendorLogout() {
  api.logout();
}

export async function registerVendor(formData) {
  try {
    // If already logged in, become-a-vendor directly; otherwise sign up first.
    const existing = api.getCachedUser() || await api.restoreSession();
    if (!existing) {
      await api.signup({
        email: formData.email,
        password: formData.password,
        fullName: formData.ownerName,
        phone: formData.phone,
      });
    }
    const res = await fetchWithAuth('/api/vendors', {
      method: 'POST',
      body: JSON.stringify({
        businessName: formData.businessName,
        ownerName: formData.ownerName,
        tagline: formData.tagline,
        description: formData.description,
        phone: formData.phone,
        whatsapp: formData.whatsapp || formData.phone,
        address: formData.address,
        area: formData.area,
        city: formData.city || 'Noida',
        pincode: formData.pincode,
        latitude: formData.latitude ?? null,
        longitude: formData.longitude ?? null,
        deliveryAvailable: !!formData.deliveryAvailable,
        pickupAvailable: formData.pickupAvailable !== false,
        offeringType: formData.services?.length
          ? (formData.sellsProducts === false ? 'services' : 'both')
          : 'products',
        services: formData.services || [],
      }),
    });
    // Becoming a vendor promotes the user's role — the server re-issues
    // the JWT with role:'vendor'. Persist it so vendor routes authorize.
    if (res.token) api.setToken(res.token);
    return { success: true, vendor: mapVendorRow(res) };
  } catch (err) {
    return {
      success: false,
      error: err.message,
      // Field-scoped duplicates (email/phone) are rendered beside the input.
      field: err.field || err.details?.field || null,
      status: err.status,
    };
  }
}

// =======================================================================
// Vendor profile updates
// =======================================================================

// Throws on failure (including validation/403). It used to return a mock
// "updated" profile, so the dashboard showed a success toast for a save that
// never reached the database — the caller's catch shows the real error now.
export async function updateVendorProfile(vendorSlug, updates) {
  {
    const body = {
      businessName: updates.businessName,
      tagline: updates.tagline,
      description: updates.description,
      phone: updates.phone,
      whatsapp: updates.whatsapp,
      address: updates.address,
      area: updates.area,
      city: updates.city,
      pincode: updates.pincode,
      coverImage: updates.coverImage,
      logoImage: updates.logoImage,
      deliveryAvailable: updates.deliveryAvailable,
      pickupAvailable: updates.pickupAvailable,
    };
    // Strip undefined fields (PATCH only updates provided keys).
    Object.keys(body).forEach(k => body[k] === undefined && delete body[k]);
    await fetchWithAuth('/api/vendors/me', { method: 'PATCH', body: JSON.stringify(body) });
    return getVendorSession();
  }
}

// =======================================================================
// Vendor plant CRUD — via /api/my-plants (ownership enforced server-side)
// =======================================================================

export async function addVendorPlant(vendorSlug, plant) {
  const payload = {
    name: plant.name,
    description: plant.description || '',
    price: Number(plant.price) || 0,
    compareAtPrice: plant.originalPrice ? Number(plant.originalPrice) : undefined,
    quantity: Number(plant.quantity) || 0,
    availability: plant.availability,
    categoryId: plant.categoryId || undefined,
    light: plant.light,
    water: plant.watering ?? plant.water,
    difficulty: plant.difficulty,
    size: plant.size,
    image: plant.image,
  };
  Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k]);

  const row = await fetchWithAuth('/api/my-plants', { method: 'POST', body: JSON.stringify(payload) });
  return mapPlantRow(row);
}

export async function updateVendorPlant(listingId, updates) {
  const payload = {};
  if (updates.name !== undefined) payload.name = updates.name;
  if (updates.description !== undefined) payload.description = updates.description;
  if (updates.price !== undefined) payload.price = Number(updates.price);
  if (updates.quantity !== undefined) payload.quantity = Number(updates.quantity);
  if (updates.availability !== undefined) payload.availability = updates.availability;
  if (updates.categoryId !== undefined) payload.categoryId = updates.categoryId;
  if (updates.light !== undefined) payload.light = updates.light;
  if (updates.watering !== undefined) payload.water = updates.watering;
  if (updates.difficulty !== undefined) payload.difficulty = updates.difficulty;
  if (updates.size !== undefined) payload.size = updates.size;
  if (updates.image !== undefined) payload.image = updates.image;
  Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k]);

  const row = await fetchWithAuth(`/api/my-plants/${listingId}`, { method: 'PATCH', body: JSON.stringify(payload) });
  return row?.id ? mapPlantRow(row) : row;
}

export async function deleteVendorPlant(listingId) {
  await fetchWithAuth(`/api/my-plants/${listingId}`, { method: 'DELETE' });
}

// =======================================================================
// Dashboard stats — all real counts now (no fabricated numbers)
// =======================================================================

export async function getVendorDashboardStats() {
  const vendor = await fetchWithAuth('/api/vendors/me');
  const [listings, stats] = await Promise.all([
    getVendorOwnListingsReal(),
    fetchWithAuth(`/api/vendors/${vendor.slug}/dashboard-stats`),
  ]);
  const activePlants = listings.filter(l => l.availability !== 'Out of Stock').length;
  const outOfStockPlants = listings.filter(l => l.availability === 'Out of Stock').length;

  return {
    storeViews: stats.storeViews ?? 0,
    productViews: stats.productViews ?? 0,
    enquiries: stats.enquiries ?? 0,
    ordersRequested: stats.ordersRequested ?? 0,
    activePlants,
    outOfStockPlants,
    totalPlants: listings.length,
  };
}

// Real listings for the logged-in vendor (their own, incl. any status).
async function getVendorOwnListingsReal() {
  const rows = await fetchWithAuth('/api/my-plants');
  return rows.map(mapPlantRow);
}

// ---------------------------------------------------------------------
// Internal: fetch with Bearer token + JSON error handling
// ---------------------------------------------------------------------
async function fetchWithAuth(path, options = {}) {
  const token = api.getToken();
  const headers = { ...(options.headers || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${api.API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.field = data?.field;
    throw err;
  }
  return data;
}

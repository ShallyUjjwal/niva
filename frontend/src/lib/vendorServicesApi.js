// =====================================================================
// Vendor Services API client — the services layer of the marketplace.
// Backend: backend/src/routes/services.routes.js
// =====================================================================

import * as api from './api';

const j = (r) => r.json();

async function req(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = api.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${api.API_BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

// The NIVA service catalog (onboarding / dashboard pickers).
export const getServiceCatalog = () => fetch(`${api.API_BASE}/api/services/catalog`).then(j);

// Public marketplace catalog: every active service from every approved
// vendor (each with its vendor's service areas). Used by the Services page
// and the Explore page so what a customer books is a real DB row priced
// server-side. Passing a societyId restricts home visits to vendors whose
// service_areas actually reach that location.
const locationQuery = (societyId) => (societyId ? `?societyId=${encodeURIComponent(societyId)}` : '');

export const getAllServices = ({ societyId = null } = {}) =>
  fetch(`${api.API_BASE}/api/services${locationQuery(societyId)}`).then(j);

// A vendor's publicly visible services (home visits filtered by location).
export const getVendorServices = (slug, { societyId = null } = {}) =>
  fetch(`${api.API_BASE}/api/services/vendor/${encodeURIComponent(slug)}${locationQuery(societyId)}`).then(j);

// A vendor's service reviews (separate from product reviews).
export const getVendorServiceReviews = (slug) => fetch(`${api.API_BASE}/api/services/vendor/${encodeURIComponent(slug)}/reviews`).then(j);

// ---------------------------------------------------------------------------
// Vendor — services CRUD
// ---------------------------------------------------------------------------

export const getMyServices = () => req('/api/services/my');

// Enable/upsert a catalog service for the logged-in vendor.
export const upsertMyService = (payload) => req('/api/services/my', { method: 'POST', body: payload });

export const updateMyService = (id, patch) => req(`/api/services/my/${id}`, { method: 'PATCH', body: patch });

// Deactivate (soft delete) — historical bookings keep their data.
export const deactivateMyService = (id) => req(`/api/services/my/${id}`, { method: 'DELETE' });

export const addMyServiceArea = (payload) => req('/api/services/my/areas', { method: 'POST', body: payload });
export const deleteMyServiceArea = (id) => req(`/api/services/my/areas/${id}`, { method: 'DELETE' });

// ---------------------------------------------------------------------------
// Vendor — booking management
// ---------------------------------------------------------------------------

export const getMyVendorServiceBookings = () => req('/api/services/my/bookings');

// Lifecycle transition: requested → accepted → scheduled → on_the_way →
// in_progress → completed (with report) — plus rejected/cancelled/rescheduled.
// A reschedule must carry the new scheduledDate + scheduledSlot: the API
// refuses to move a booking without a real new appointment.
export const setBookingStatus = (bookingId, status, { report, extraCharges, scheduledDate, scheduledSlot } = {}) =>
  req(`/api/services/my/bookings/${bookingId}/status`, {
    method: 'PATCH',
    body: {
      status,
      ...(report ? { report } : {}),
      ...(extraCharges !== undefined ? { report: { ...(report || {}), extraCharges } } : {}),
      ...(scheduledDate ? { scheduledDate } : {}),
      ...(scheduledSlot ? { scheduledSlot } : {}),
    },
  });

// ---------------------------------------------------------------------------
// Customer — booking flow
// ---------------------------------------------------------------------------

// All §15 rules enforced server-side (area, availability, double booking,
// server-side price). source: 'direct' | 'niva_care'.
export const bookVendorService = (payload) => req('/api/services/bookings', { method: 'POST', body: payload });

export const getMyServiceBookings = () => req('/api/services/mine');

// One booking with its persisted status history — the tracking page. The API
// enforces that the caller owns the booking (or is its vendor / an admin).
export const getServiceBooking = (bookingId) => req(`/api/services/bookings/${bookingId}`);

export const cancelServiceBooking = (bookingId) => req(`/api/services/bookings/${bookingId}/cancel`, { method: 'PATCH' });

// Review a completed booking (overall + quality/professionalism/punctuality).
export const reviewServiceBooking = (bookingId, payload) =>
  req(`/api/services/bookings/${bookingId}/review`, { method: 'POST', body: payload });

export const getServiceReport = (bookingId) => req(`/api/services/bookings/${bookingId}/report`);

// =====================================================================
// Customer-location coverage — one place that answers "can this vendor
// serve the selected location?" for products and services.
//
// The marketplace already stores two independent coverage signals:
//   • product delivery  → vendors.delivery_available / pickup_available
//                         scoped to vendors.city (the only product
//                         coverage data the schema has)
//   • garden services   → service_areas rows (area_label, city), the same
//                         rows the booking endpoint already validates
//                         against
//
// They are deliberately NOT merged: a vendor can deliver plants to a city
// but only travel to a few sectors for services, or the other way round.
// This module is shared by discovery, storefront, plants, services,
// installers and booking so UI and server can never disagree.
// =====================================================================
import { pool } from '../db.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const lower = (v) => text(v).toLowerCase();

// Resolve the customer's selection into one canonical object. A society id
// (the real location selector's value) is the most accurate source: the
// server reads its name/city instead of trusting free text from the client.
// Explicit city/area/pincode are accepted for API callers that only have a
// label; no location at all is a valid state (unfiltered browsing).
export async function resolveLocation(query = {}) {
  const societyId = text(query.societyId);
  const city = text(query.city);
  const area = text(query.area);
  const pincode = text(query.pincode);

  if (societyId) {
    if (!UUID_RE.test(societyId)) {
      return { error: 'That location is not recognised. Pick your location again.' };
    }
    const { rows } = await pool.query(
      `select s.id, s.name, c.name as city
         from societies s join cities c on c.id = s.city_id
        where s.id = $1`,
      [societyId],
    );
    if (!rows[0]) {
      return { error: 'That location no longer exists. Pick your location again.' };
    }
    return {
      provided: true,
      id: rows[0].id,
      name: rows[0].name,
      city: rows[0].city || '',
      area,
      pincode,
    };
  }

  if (city || area || pincode) {
    return { provided: true, id: null, name: area, city, area, pincode };
  }
  return { provided: false, id: null, name: '', city: '', area: '', pincode: '' };
}

// A vendor's service area label is seeded free text ("Sector 49"). A society
// name carries the locality ("ATS Village, Sector 93A"), so containment is
// the matching rule the UI has always used for coverage. Numeric labels are
// treated as pincodes and only match an exact pincode.
export function areaMatches(areaLabel, location) {
  const label = lower(areaLabel);
  if (!label || !location?.provided) return false;
  if (/^\d{5,6}$/.test(label)) {
    return Boolean(location.pincode) && label === lower(location.pincode);
  }
  const haystack = `${location.name || ''} ${location.area || ''}`.toLowerCase();
  return haystack.includes(label);
}

export function matchesAnyArea(areaLabels, location) {
  if (!location?.provided) return true;
  return (Array.isArray(areaLabels) ? areaLabels : []).some((label) => areaMatches(label, location));
}

// Product coverage: a delivery truck or a pickup counter in the customer's
// city. Cities are compared case-insensitively; no pincode/radius claim is
// invented because the schema stores no product delivery polygons.
export function productServiceable(vendor, location) {
  if (!location?.provided) return true;
  const sameCity = Boolean(vendor?.city) && lower(vendor.city) === lower(location.city);
  if (!sameCity) return false;
  return Boolean(vendor.delivery_available || vendor.pickup_available);
}

export function deliveryServiceable(vendor, location) {
  if (!location?.provided) return Boolean(vendor?.delivery_available);
  return Boolean(
    vendor?.delivery_available
    && vendor?.city
    && lower(vendor.city) === lower(location.city),
  );
}

export function pickupServiceable(vendor, location) {
  if (!location?.provided) return Boolean(vendor?.pickup_available);
  return Boolean(
    vendor?.pickup_available
    && vendor?.city
    && lower(vendor.city) === lower(location.city),
  );
}

// Service coverage is independent of product delivery: the vendor travels to
// the customer's locality only when a service_areas row matches it.
export function servicesServiceable(areaLabels, location) {
  return matchesAnyArea(areaLabels, location);
}

export function serviceabilityFor(vendor, areaLabels, location) {
  const delivery = deliveryServiceable(vendor, location);
  const pickup = pickupServiceable(vendor, location);
  const services = servicesServiceable(areaLabels, location);
  return {
    locationProvided: Boolean(location?.provided),
    delivery,
    pickup,
    products: delivery || pickup,
    services,
    serviceable: delivery || pickup || services,
  };
}

// Load every vendor's service-area labels in one query (discovery lists).
export async function loadServiceAreas(vendorIds) {
  const ids = (vendorIds || []).filter((id) => UUID_RE.test(String(id)));
  const map = new Map();
  if (!ids.length) return map;
  const { rows } = await pool.query(
    'select vendor_id, area_label from service_areas where vendor_id = any($1::uuid[])',
    [ids],
  );
  for (const row of rows) {
    if (!map.has(row.vendor_id)) map.set(row.vendor_id, []);
    map.get(row.vendor_id).push(row.area_label);
  }
  return map;
}

export { UUID_RE as LOCATION_UUID_RE };

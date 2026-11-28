// =====================================================================
// GET /api/locations — real location data behind the customer location
// selector (Phase 3 of the launch audit).
//
// All three endpoints read ONLY the seeded cities/societies tables —
// there is no simulated detection anywhere here. Distances are computed
// server-side with the haversine formula over the stored society
// coordinates, so any distance the UI shows is a real one.
//
//   GET /api/locations/societies?q=   search societies (and their cities)
//   GET /api/locations/cities         every city that has societies
//   GET /api/locations/nearest?lat=&lng=&radiusKm=
//                                     nearest society to a real coordinate
// =====================================================================
import { Router } from 'express';
import { pool } from '../db.js';
import { ah } from '../middleware/auth.js';

const router = Router();

// Search societies by society OR city name. Empty q returns everything
// (the tables are tiny — 6 societies / 6 cities in the seed).
router.get('/societies', ah(async (req, res) => {
  const q = (req.query.q || '').toString().trim().slice(0, 80);
  const { rows } = await pool.query(
    `select s.id, s.name, s.latitude, s.longitude,
            c.name as city, c.state, c.slug as city_slug
       from societies s
       join cities c on c.id = s.city_id
      where ($1 = '' or s.name ilike '%' || $1 || '%' or c.name ilike '%' || $1 || '%')
      order by s.name asc
      limit 50`,
    [q],
  );
  res.json(rows.map((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    citySlug: r.city_slug,
    state: r.state,
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
  })));
}));

router.get('/cities', ah(async (req, res) => {
  const { rows } = await pool.query(
    `select c.id, c.name, c.state, c.slug,
            count(s.id)::int as society_count
       from cities c
       left join societies s on s.city_id = c.id
      group by c.id
      order by c.name asc`,
  );
  res.json(rows.map((r) => ({
    id: r.id,
    name: r.name,
    state: r.state,
    slug: r.slug,
    societyCount: r.society_count,
  })));
}));

// Nearest society to a real device coordinate. Returns 404 with an honest
// message when nothing is listed within the radius — the UI must then fall
// back to manual selection instead of inventing a location.
router.get('/nearest', ah(async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  const radiusKm = parseFloat(req.query.radiusKm || '25');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'A valid latitude and longitude are required.' });
  }
  const maxKm = Number.isFinite(radiusKm) && radiusKm > 0 ? Math.min(radiusKm, 500) : 25;

  // Haversine over the stored society coordinates (6371 = Earth radius, km).
  const { rows } = await pool.query(
    `select s.id, s.name, s.latitude, s.longitude,
            c.name as city, c.state, c.slug as city_slug,
            6371 * acos(
              least(1.0, greatest(-1.0,
                cos(radians($1)) * cos(radians(s.latitude)) *
                cos(radians(s.longitude) - radians($2)) +
                sin(radians($1)) * sin(radians(s.latitude))
              ))
            ) as distance_km
       from societies s
       join cities c on c.id = s.city_id
      order by distance_km asc
      limit 1`,
    [lat, lng],
  );
  const nearest = rows[0];
  if (!nearest || Number(nearest.distance_km) > maxKm) {
    return res.status(404).json({
      error: `No listed society within ${Math.round(maxKm)} km of that point. Search for yours instead.`,
    });
  }
  res.json({
    id: nearest.id,
    name: nearest.name,
    city: nearest.city,
    citySlug: nearest.city_slug,
    state: nearest.state,
    latitude: Number(nearest.latitude),
    longitude: Number(nearest.longitude),
    distanceKm: Math.round(Number(nearest.distance_km) * 10) / 10,
  });
}));

export default router;

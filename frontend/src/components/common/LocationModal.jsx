import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import {
  MapPin,
  X,
  Check,
  Search,
  Navigation,
  Store,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import WaitlistCard from './WaitlistCard';
import { isSocietyCovered } from '../../lib/coverage';

// ---------------------------------------------------------------------
// "Your Location" — honest location selector.
//
// Everything shown here comes from real data:
//   • society/city lists  → GET /api/locations/*  (seeded DB tables)
//   • covered areas       → GET /api/services/coverage (the sectors our
//     approved vendors actually reach)
//   • "Use my current location" → navigator.geolocation, only on an
//     explicit click, then resolved to the nearest listed society by the
//     server. Permission denial / timeout / no-coverage fall back to the
//     search list — no simulated detection, no fabricated coordinates,
//     and no claim that GPS can identify a floor or floor orientation.
//
// When the chosen society is outside every served area — or the customer's
// society isn't listed at all — the selector offers the waitlist instead of
// leaving them at a dead end.
// ---------------------------------------------------------------------
const GEO_MESSAGES = {
  1: 'Location permission denied — search for your society instead.',
  2: "Your location couldn't be determined — search for your society instead.",
  3: 'Finding your location timed out — try again or search instead.',
};

export default function LocationModal() {
  const {
    isLocationModalOpen,
    setIsLocationModalOpen,
    currentCity,
    setCurrentCity,
    currentSociety,
    setCurrentSociety,
  } = useGarden();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [cities, setCities] = useState([]);
  // Covered area labels from the server ([] while unknown — the waitlist is
  // never offered on a guess).
  const [coverage, setCoverage] = useState([]);
  // geo: 'idle' | 'locating' | 'error' — never 'success' without a real fix.
  const [geo, setGeo] = useState({ status: 'idle', message: '' });
  const [nearby, setNearby] = useState(null); // { key, count, names }
  const searchInputRef = useRef(null);

  // One exit path for every close (overlay, X, Escape, selection) so the
  // query and geo-error state are reset in the event that closes the
  // dialog — not in an effect — and the selector always reopens fresh.
  const close = useCallback(() => {
    setQuery('');
    setGeo({ status: 'idle', message: '' });
    setIsLocationModalOpen(false);
  }, [setIsLocationModalOpen]);

  // Load the lists + focus the search whenever the selector opens.
  useEffect(() => {
    if (!isLocationModalOpen) return undefined;
    let cancelled = false;
    searchInputRef.current?.focus();

    api.searchSocieties('')
      .then((rows) => { if (!cancelled) { setResults(rows); setSearchError(null); } })
      .catch(() => { if (!cancelled) setSearchError('Could not load societies. Check your connection and try again.'); });
    api.getCities()
      .then((rows) => { if (!cancelled) setCities(rows); })
      .catch(() => { if (!cancelled) setCities([]); });
    api.getServiceCoverage()
      .then((res) => { if (!cancelled) setCoverage(res?.areas || []); })
      .catch(() => { if (!cancelled) setCoverage([]); });

    return () => { cancelled = true; };
  }, [isLocationModalOpen]);

  // Debounced search (250 ms) against the real societies table.
  useEffect(() => {
    if (!isLocationModalOpen) return undefined;
    if (!query.trim()) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearching(true);
      api.searchSocieties(query.trim())
        .then((rows) => { if (!cancelled) { setResults(rows); setSearchError(null); } })
        .catch(() => { if (!cancelled) setSearchError('Search failed. Check your connection and try again.'); })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, isLocationModalOpen]);

  // Escape closes the selector (keyboard accessibility for dialogs).
  useEffect(() => {
    if (!isLocationModalOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isLocationModalOpen, close]);

  // Real nearby-vendor context for the selected location — fetched from the
  // existing PostGIS/haversine nearby_vendors endpoint. Keyed by coordinate
  // (stale data is derived away during render, not cleared in an effect);
  // on any failure the strip is hidden rather than filled with mock data.
  const societyKey = (isLocationModalOpen && currentSociety?.latitude != null && currentSociety?.longitude != null)
    ? `${currentSociety.latitude},${currentSociety.longitude}`
    : null;
  const nearbyForSociety = (nearby && nearby.key === societyKey) ? nearby : null;
  useEffect(() => {
    if (!societyKey) return undefined;
    let cancelled = false;
    const [lat, lng] = societyKey.split(',');
    const qs = new URLSearchParams({ lat, lng, radiusKm: '10' });
    if (currentSociety?.dbId) qs.set('societyId', currentSociety.dbId);
    fetch(`${api.API_BASE}/api/vendors?${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((rows) => {
        if (cancelled) return;
        setNearby({
          key: societyKey,
          count: rows.length,
          names: rows.slice(0, 3).map((v) => v.business_name ?? v.businessName).filter(Boolean),
        });
      })
      .catch(() => { /* unknown — strip stays hidden */ });
    return () => { cancelled = true; };
  }, [societyKey]);

  // Picking a location is silent: the modal closes and the location pill in
  // the navbar immediately shows where the customer is browsing.
  const applySelection = (row) => {
    const shaped = api.societyShape(row);
    setCurrentSociety(shaped);
    setCurrentCity((prev) => (prev?.id === row.citySlug ? prev : api.cityFromSociety(row)));
    close();
  };

  const handleUseCurrentLocation = () => {
    if (geo.status === 'locating') return;
    if (!('geolocation' in navigator)) {
      setGeo({ status: 'error', message: 'This browser cannot share a location — search for your society instead.' });
      return;
    }
    setGeo({ status: 'locating', message: '' });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const nearest = await api.getNearestSociety(pos.coords.latitude, pos.coords.longitude);
          applySelection(nearest);
        } catch (err) {
          setGeo({
            status: 'error',
            message: err?.message || 'No listed society near that point — search for yours instead.',
          });
        }
      },
      (err) => {
        setGeo({
          status: 'error',
          message: GEO_MESSAGES[err?.code] || 'Your location could not be shared — search for your society instead.',
        });
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  if (!isLocationModalOpen) return null;

  const isSelected = (id) => currentSociety?.id === id;

  // Coverage is only meaningful once it has loaded; while it is empty we
  // assume covered so we never nag a customer who can actually be served.
  const areaLabels = coverage.map((a) => a.label);
  const selectedCovered = areaLabels.length === 0
    ? true
    : isSocietyCovered(currentSociety?.name, areaLabels);
  const noMatch = !searchError && !searching && results.length === 0 && !!query.trim();

  return (
    <div className="modal-overlay" onClick={close}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '580px' }}
        role="dialog"
        aria-modal="true"
        aria-label="Your Location"
      >
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-surface)',
        }}>
          <div>
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: 'var(--color-forest)' }}>
              Your Location
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
              Find plants, nurseries and garden services near you.
            </p>
          </div>
          <button
            onClick={close}
            style={{ padding: '6px' }}
            aria-label="Close location selector"
          >
            <X size={20} color="var(--color-charcoal-light)" />
          </button>
        </div>

        <div style={{ padding: '24px' }}>
          {/* Selected-location indicator */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '14px 16px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-forest-pale)',
            border: '1px solid var(--color-forest)',
            marginBottom: '18px',
          }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '50%',
              background: 'var(--color-forest)', color: '#FFFFFF',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>
              <MapPin size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--color-forest)' }}>
                {currentSociety?.name}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)' }}>
                {[currentSociety?.city, currentCity?.state].filter(Boolean).join(' · ')}
                {currentSociety?.distanceKm != null && ` · ${currentSociety.distanceKm} km away`}
              </div>
            </div>
          </div>

          {/* Search */}
          <div style={{ position: 'relative', marginBottom: '12px' }}>
            <Search size={16} color="var(--color-terracotta)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your society, locality or city…"
              aria-label="Search societies and cities"
              style={{
                width: '100%',
                padding: '10px 36px 10px 38px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                outline: 'none',
                fontSize: '0.86rem',
              }}
            />
            {searching && (
              <Loader2 size={15} color="var(--color-charcoal-muted)" className="animate-spin"
                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)' }} />
            )}
          </div>

          {/* Current location — explicit user action only */}
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={geo.status === 'locating'}
            className="btn btn-secondary btn-sm"
            style={{ width: '100%', justifyContent: 'center', marginBottom: '8px' }}
          >
            {geo.status === 'locating'
              ? <><Loader2 size={14} className="animate-spin" /> Finding your location…</>
              : <><Navigation size={14} /> Use my current location</>}
          </button>
          {geo.status === 'error' && (
            <div style={{
              display: 'flex', alignItems: 'flex-start', gap: '6px',
              fontSize: '0.78rem', color: 'var(--color-terracotta)',
              marginBottom: '12px', lineHeight: '1.4',
            }} role="alert">
              <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>{geo.message}</span>
            </div>
          )}

          {/* City chips (real cities from the database) */}
          {cities.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
              {cities.map((city) => {
                const active = query.trim().toLowerCase() === city.name.toLowerCase();
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => setQuery(active ? '' : city.name)}
                    className={`filter-chip ${active ? 'active' : ''}`}
                    style={{ fontSize: '0.76rem', padding: '5px 11px' }}
                  >
                    <MapPin size={11} style={{ marginRight: '4px' }} />
                    {city.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Results */}
          {searchError && (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-terracotta)', marginBottom: '8px' }}>
              {searchError}
            </p>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '230px', overflowY: 'auto' }}>
            {noMatch && (
              <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', textAlign: 'center', padding: '16px 0' }}>
                No societies match “{query.trim()}”. Try your city name — or join the waitlist below.
              </p>
            )}
            {results.map((soc) => {
              const selected = isSelected(soc.id);
              return (
                <button
                  key={soc.id}
                  onClick={() => applySelection(soc)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: selected ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                    border: `1px solid ${selected ? 'var(--color-forest)' : 'var(--color-border)'}`,
                    textAlign: 'left',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <div style={{
                      width: '32px', height: '32px', borderRadius: '8px',
                      background: selected ? 'var(--color-forest)' : '#FFFFFF',
                      color: selected ? '#FFFFFF' : 'var(--color-forest)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    }}>
                      <MapPin size={15} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.88rem', fontWeight: '700', color: 'var(--color-forest)' }}>
                        {soc.name}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)' }}>
                        {[soc.city, soc.state].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  </div>
                  {areaLabels.length > 0 && !isSocietyCovered(soc.name, areaLabels) && (
                    <span
                      className="badge badge-gold"
                      style={{ fontSize: '0.64rem', flexShrink: 0, marginLeft: '8px' }}
                    >
                      Not served yet
                    </span>
                  )}
                  {selected && (
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%',
                      background: 'var(--color-forest)', color: '#FFF',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    }}>
                      <Check size={12} />
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Waitlist — the honest next step when the chosen society is
              outside every area our vendors serve. Hidden while the customer
              is actively searching so it never competes with the card below
              (two forms at once is noise, not help). */}
          {!searchError && !selectedCovered && !query.trim() && (
            <div style={{ marginTop: '14px' }}>
              <WaitlistCard
                key={currentSociety?.id || currentSociety?.name}
                society={currentSociety?.name}
                city={currentSociety?.city}
                source="location_modal"
                servedAreas={areaLabels}
                compact
              />
            </div>
          )}

          {/* The society isn't in our database at all — capture it as free
              text so an unlisted society is not a dead end either. Keyed by
              the query so a new search starts a fresh form. */}
          {noMatch && (
            <div style={{ marginTop: '14px' }}>
              <WaitlistCard
                key={`q:${query.trim()}`}
                editableSociety
                society={query.trim()}
                city={currentCity?.name}
                source="location_modal"
                servedAreas={areaLabels}
                compact
              />
            </div>
          )}

          {/* Real nearby vendors for the selected location */}
          {nearbyForSociety && (
            <div style={{
              marginTop: '16px', padding: '12px 14px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-subtle)',
              border: '1px solid var(--color-border)',
            }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-forest)',
              }}>
                <Store size={14} />
                {nearbyForSociety.count > 0
                  ? `${nearbyForSociety.count} nursery & garden ${nearbyForSociety.count === 1 ? 'store' : 'stores'} within 10 km`
                  : 'No stores listed within 10 km yet'}
              </div>
              {nearbyForSociety.count > 0 && nearbyForSociety.names.length > 0 && (
                <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
                  {nearbyForSociety.names.join(' · ')}
                  {nearbyForSociety.count > nearbyForSociety.names.length && ' · and more'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

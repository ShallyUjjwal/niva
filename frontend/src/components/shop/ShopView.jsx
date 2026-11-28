import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import ProductCard from './ProductCard';
import {
  SlidersHorizontal,
  X,
  Sun,
  RotateCcw,
  Check,
  Heart,
  Sprout,
  ShieldCheck,
  Ruler,
  Package,
} from 'lucide-react';

// =====================================================================
// One shopping experience for Plants | Seeds | Pots (route #/plants).
// The selected catalog drives (1) products shown, (2) which filters are
// offered, and (3) filter values. All three catalogs are real rows in
// PostgreSQL (`plants` + `categories`), served by one API — Seeds and Pots
// are catalog categories, not a mock array.
// =====================================================================

const CATALOGS = [
  { id: 'plants', label: 'Plants' },
  { id: 'seeds', label: 'Seeds' },
  { id: 'pots', label: 'Pots' },
];

// Human copy for the empty state when a whole category has no inventory yet.
const COMING_SOON = {
  seeds: 'Seeds are coming soon',
  pots: 'Pots & supplies are coming soon',
};

// Server category slug → plant-filter chip id. Additional server categories
// (loaded from the API) are appended to this list at runtime.
const CATEGORY_SLUGS = {
  indoor: 'indoor-plants',
  balcony: 'outdoor-plants',
  'low-light': 'indoor-plants',
  flowering: 'flowering-plants',
  beginner: 'indoor-plants',
  'herbs-seeds': 'herbs',
};

// Homepage collection cards (QuickDiscovery) → initial shop filters, handed
// over one-shot via sessionStorage ('niva.shop.preset'). Only collections
// that map to something REAL are listed: a DB category slug, or a client-side
// attribute/badge filter that actually matches catalog rows. A collection
// with no backing inventory is not offered at all rather than linked to an
// empty or unfiltered page.
const COLLECTION_PRESETS = {
  indoor: { selectedCategory: 'indoor' },
  balcony: { selectedCategory: 'balcony' },
  'low-light': { selectedCategory: 'low-light' },
  flowering: { selectedCategory: 'flowering' },
  beginner: { selectedCategory: 'beginner' },
  'herbs-seeds': { selectedCategory: 'herbs-seeds' },
  'pet-friendly': { selectedCategory: 'all', onlyPetFriendly: true },
  'air-purifying': { selectedCategory: 'all', onlyAirPurifying: true },
};

const STATIC_CATEGORIES = [
  { id: 'all', label: 'All Categories' },
  { id: 'indoor', label: 'Indoor Living' },
  { id: 'balcony', label: 'Balcony & Sun' },
  { id: 'low-light', label: 'Low Light Moody' },
  { id: 'flowering', label: 'Flowering & Fragrant' },
  { id: 'beginner', label: 'Beginner Starter' },
];

const CATEGORY_SLUGS_REVERSE = new Set(Object.values(CATEGORY_SLUGS));

const SORT_PARAMS = {
  popular: 'popular',
  rating: 'rating',
  'price-low': 'price-asc',
  'price-high': 'price-desc',
};

// Sticky sidebar offset — the fixed navbar height plus breathing room.
const STICKY_TOP = 'calc(var(--nav-height, 74px) + 16px)';

export default function ShopView() {
  const { searchQuery, setSearchQuery, wishlist, setIsWishlistOpen, shopCatalog, setShopCatalog, activeTab, currentSociety, setIsLocationModalOpen } = useGarden();
  const societyId = currentSociety?.dbId || null;

  // Legacy #/seeds deep link renders the Shop tab; open it on the Seeds
  // catalog so the link still means what it says. Runs on tab changes only,
  // so choosing Plants/Pots inside the page is never overridden.
  useEffect(() => {
    if (activeTab === 'seeds') setShopCatalog('seeds');
  }, [activeTab, setShopCatalog]);

  // Filters State — grouped per catalog so switching the selector never
  // leaves a stale plant filter applied to seeds or vice versa.
  const [plantFilters, setPlantFilters] = useState({
    selectedCategory: 'all',
    maxPrice: 2000,
    selectedLight: 'all',
    selectedDifficulty: 'all',
    onlyPetFriendly: false,
    onlyAirPurifying: false,
    onlySummerHardy: false,
    onlyWishlisted: false,
    sortBy: 'popular',
  });
  const [seedFilters, setSeedFilters] = useState({ category: 'All', sortBy: 'popular' });
  const [potFilters, setPotFilters] = useState({ material: 'all', maxPrice: 2000, sortBy: 'popular' });

  // Footer deep links (New Arrivals / Best Sellers) preset the plants sort
  // and homepage collection cards preset the category via sessionStorage
  // right before navigating here. Consume + clear both on mount so a preset
  // only applies to the link that set it (no stale filter on later visits).
  useEffect(() => {
    let sortPreset = null;
    let collectionPreset = null;
    try {
      sortPreset = window.sessionStorage.getItem('niva.shop.sort');
      collectionPreset = window.sessionStorage.getItem('niva.shop.preset');
      if (sortPreset) window.sessionStorage.removeItem('niva.shop.sort');
      if (collectionPreset) window.sessionStorage.removeItem('niva.shop.preset');
    } catch { /* private mode */ }
    const sortOk = ['popular', 'rating', 'price-low', 'price-high', 'newest'].includes(sortPreset);
    const collection = COLLECTION_PRESETS[collectionPreset];
    if (!sortOk && !collection) return;
    setPlantFilters(prev => ({
      ...prev,
      ...(sortOk ? { sortBy: sortPreset } : {}),
      ...(collection || {}),
    }));
  }, []);

  const selectedCategory = plantFilters.selectedCategory;
  const maxPrice = plantFilters.maxPrice;
  const selectedLight = plantFilters.selectedLight;
  const selectedDifficulty = plantFilters.selectedDifficulty;
  const onlyPetFriendly = plantFilters.onlyPetFriendly;
  const onlyAirPurifying = plantFilters.onlyAirPurifying;
  const onlySummerHardy = plantFilters.onlySummerHardy;
  const onlyWishlisted = plantFilters.onlyWishlisted;

  const setPf = (patch) => setPlantFilters(prev => ({ ...prev, ...patch }));

  // Each catalog keeps its own sort, so switching tabs never carries a sort
  // chosen for another product type. All three are resolved by the API.
  const activeSort = shopCatalog === 'plants'
    ? plantFilters.sortBy
    : shopCatalog === 'seeds' ? seedFilters.sortBy : potFilters.sortBy;
  const setActiveSort = (value) => {
    if (shopCatalog === 'plants') setPf({ sortBy: value });
    else if (shopCatalog === 'seeds') setSeedFilters(prev => ({ ...prev, sortBy: value }));
    else setPotFilters(prev => ({ ...prev, sortBy: value }));
  };

  // Mobile Filter Drawer Toggle
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const mobileFilterRef = useRef(null);
  useEffect(() => {
    if (isMobileFilterOpen && mobileFilterRef.current) {
      mobileFilterRef.current.scrollTop = 0;
    }
  }, [isMobileFilterOpen]);

  // Server data — every catalog (Plants, Seeds, Pots) comes from the same
  // PostgreSQL-backed /api/plants endpoint, filtered by its category slug.
  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [categoryCounts, setCategoryCounts] = useState(null);

  // Fetch from the real backend whenever catalog/search/category/price/sort change.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    // Drop the previous catalog's rows immediately so a Seeds tab never shows
    // leftover Plants while its own request is in flight.
    setPlants([]);

    // 'all' is a UI pseudo-category meaning "no filter" — never send it,
    // the backend would otherwise compare c.slug='all' and return zero rows.
    const apiCategory = shopCatalog === 'plants'
      ? (selectedCategory === 'all' ? undefined : (CATEGORY_SLUGS[selectedCategory] || selectedCategory))
      : shopCatalog;
    const priceCap = shopCatalog === 'plants' ? maxPrice : shopCatalog === 'pots' ? potFilters.maxPrice : 2000;

    api.browsePlants({
      search: searchQuery || undefined,
      category: apiCategory,
      // The Plants tab owns this shared table's plant rows only; Seeds/Pots
      // have their own category tabs (and their own pagination).
      excludeCategories: shopCatalog === 'plants' ? 'seeds,pots' : undefined,
      maxPrice: priceCap < 2000 ? priceCap : undefined,
      sort: SORT_PARAMS[activeSort],
      pageSize: 60,
      // Only products whose vendor can deliver/pickup in the selected city.
      societyId: societyId || undefined,
    })
      .then(res => {
        if (cancelled) return;
        // Merge DB attributes (badges, petFriendly, botanicalName, …) so
        // ProductCard / ProductDetailModal keep working unchanged.
        const mapped = (res.plants || []).map(r => ({
          ...r,
          ...r.attributes,
          gallery: (r.images || []).map(i => i.url).filter(Boolean),
          vendor: r.vendorName,
          vendorSlug: r.vendorSlug,
        }));
        setPlants(mapped);
      })
      .catch(err => { if (!cancelled) setLoadError(err.message || 'Could not load plants.'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [searchQuery, selectedCategory, maxPrice, activeSort, shopCatalog, potFilters.maxPrice, societyId]);

  // Load category counts once so the sidebar reflects the live catalog.
  useEffect(() => {
    let cancelled = false;
    api.getCategories()
      .then(cats => {
        if (cancelled) return;
        // Keep the curated static chips first, append any extra server categories.
        setCategoryCounts(cats);
      })
      .catch(() => {}); // static list remains the fallback
    return () => { cancelled = true; };
  }, []);

  // Client-side refinements for catalog attributes the API list
  // endpoint does not expose as query parameters (seed type, pot material).
  // Search and price are applied by the server.
  // endpoint does not expose (light/difficulty/pet/air/summer/wishlist).
  const filteredPlants = useMemo(() => {
    return plants.filter(plant => {
      // The Plants tab shows plants only. "All Categories" intentionally sends
      // no category filter to the API, which now also holds the Seed/Pot
      // catalog rows, so they are excluded here.
      if (plant.categorySlug === 'seeds' || plant.categorySlug === 'pots') return false;

      if (selectedLight !== 'all') {
        const light = (plant.light || '').toLowerCase();
        if (selectedLight === 'low' && !light.includes('low')) return false;
        if (selectedLight === 'bright' && !light.includes('bright')) return false;
        if (selectedLight === 'direct' && !light.includes('direct')) return false;
      }

      if (selectedDifficulty !== 'all') {
        if (selectedDifficulty === 'easy' && plant.difficulty !== 'Easy' && plant.difficulty !== 'Unkillable') return false;
        if (selectedDifficulty === 'unkillable' && plant.difficulty !== 'Unkillable') return false;
      }

      if (onlyPetFriendly && !plant.petFriendly) return false;
      // Air-purifying is expressed as badges in the catalog ("Air Purifier",
      // "NASA Air Purifier", "Bedroom Oxygen Hero") — there is no separate
      // airPurifying attribute, so match the badges directly.
      if (onlyAirPurifying && !(Array.isArray(plant.badges) && plant.badges.some(b => /air|nasa|oxygen/i.test(b)))) return false;
      if (onlySummerHardy && !plant.delhiSummerHardy) return false;
      if (onlyWishlisted && !wishlist.includes(plant.id)) return false;

      return true;
    });
  }, [plants, selectedLight, selectedDifficulty, onlyPetFriendly, onlyAirPurifying, onlySummerHardy, onlyWishlisted, wishlist]);

  const filteredSeeds = useMemo(() => {
    if (seedFilters.category === 'All') return plants;
    return plants.filter(s => s.seedType === seedFilters.category);
  }, [plants, seedFilters.category]);

  const filteredPots = useMemo(() => {
    if (potFilters.material === 'all') return plants;
    return plants.filter(p => p.materialGroup === potFilters.material);
  }, [plants, potFilters.material]);

  const resetFilters = () => {
    setPlantFilters({ selectedCategory: 'all', maxPrice: 2000, selectedLight: 'all', selectedDifficulty: 'all', onlyPetFriendly: false, onlyAirPurifying: false, onlySummerHardy: false, onlyWishlisted: false, sortBy: 'popular' });
    setSeedFilters({ category: 'All', sortBy: 'popular' });
    setPotFilters({ material: 'all', maxPrice: 2000, sortBy: 'popular' });
    setSearchQuery('');
  };

  // Current catalog's result list (used by the shared grid + count line)
  const results = shopCatalog === 'seeds' ? filteredSeeds : shopCatalog === 'pots' ? filteredPots : filteredPlants;
  const noun = shopCatalog === 'seeds' ? 'seed packs' : shopCatalog === 'pots' ? 'pots & supplies' : 'plants';
  const catalogLabel = CATALOGS.find(c => c.id === shopCatalog)?.label || 'Products';
  // A whole category with no inventory yet (fresh database, before seeding)
  // gets an honest "coming soon" instead of a generic no-match message.
  const catalogComingSoon = !loading && !loadError && plants.length === 0 && COMING_SOON[shopCatalog];
  // No rows at all with a location selected means no vendor can deliver this
  // catalog there — say so instead of blaming the filters.
  const noProductsForLocation = !loading && !loadError && plants.length === 0
    && Boolean(societyId) && !searchQuery.trim();

  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container">

        {!societyId && (
          <div className="card-base" style={{ padding: '14px 18px', marginBottom: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)' }}>
              Choose your delivery location to see products that can actually reach you.
            </span>
            <button className="btn btn-primary btn-sm" onClick={() => setIsLocationModalOpen(true)}>Choose location</button>
          </div>
        )}

        {/* Header Bar — compact; the product experience starts immediately */}
        <div style={{ marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: 'var(--color-forest)', lineHeight: '1.15', margin: 0 }}>
                Shop
              </h1>
            </div>

            {/* Sort & Mobile filter trigger */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <button
                onClick={() => setIsMobileFilterOpen(true)}
                className="btn btn-secondary btn-sm show-on-mobile-only"
                style={{ display: 'none' }}
              >
                <SlidersHorizontal size={15} /> Filters
              </button>

              {wishlist.length > 0 && (
                <button
                  onClick={() => setIsWishlistOpen(true)}
                  className="btn btn-secondary btn-sm"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    borderColor: 'rgba(155, 94, 60, 0.3)',
                    background: 'var(--color-terracotta-pale)',
                    color: 'var(--color-terracotta)',
                    fontWeight: '700'
                  }}
                >
                  <Heart size={14} fill="var(--color-terracotta)" /> Wishlist ({wishlist.length})
                </button>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--bg-surface)', padding: '6px 14px', borderRadius: 'var(--radius-full)', border: '1px solid var(--color-border)' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-light)', fontWeight: '600' }}>Sort:</span>
                <select
                  value={activeSort}
                  onChange={(e) => setActiveSort(e.target.value)}
                  style={{ background: 'transparent', border: 'none', outline: 'none', fontSize: '0.84rem', fontWeight: '700', color: 'var(--color-forest)', cursor: 'pointer' }}
                >
                  <option value="popular">Most Popular</option>
                  <option value="rating">Highest Rated</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="newest">New Arrivals</option>
                </select>
              </div>
            </div>
          </div>

          {/* Category selector: Plants | Seeds | Pots — controls products,
              filters and filter values. */}
          <div style={{ display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' }}>
            {CATALOGS.map(c => (
              <button
                key={c.id}
                onClick={() => setShopCatalog(c.id)}
                style={{
                  padding: '8px 18px',
                  borderRadius: 'var(--radius-full)',
                  fontSize: '0.88rem',
                  fontWeight: shopCatalog === c.id ? '700' : '500',
                  color: shopCatalog === c.id ? '#FFFFFF' : 'var(--color-charcoal)',
                  background: shopCatalog === c.id ? 'var(--color-forest)' : 'var(--bg-surface)',
                  border: '1px solid ' + (shopCatalog === c.id ? 'var(--color-forest)' : 'var(--color-border)'),
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                {c.id === 'plants' && <Sprout size={14} />}
                {c.id === 'seeds' && <Package size={14} />}
                {c.id === 'pots' && <Ruler size={14} />}
                {c.label}
              </button>
            ))}
          </div>

          {/* Active Search Notification if any */}
          {searchQuery && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'var(--color-forest-pale)',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.84rem',
              color: 'var(--color-forest)',
              marginTop: '14px'
            }}>
              <span>Filtering for: <strong>"{searchQuery}"</strong></span>
              <button onClick={() => setSearchQuery('')} style={{ padding: 0, display: 'flex' }}>
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        {/* Layout: Sidebar Filters + Products Grid.
            The aside is position: sticky — it must be a direct grid child and
            the grid row must be allowed to grow to the products' height
            (align-items: start on the grid, no fixed height / overflow on any
            ancestor), so the sidebar pins below the navbar and stays visible
            for the full product scroll, releasing at the grid's bottom. */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '260px minmax(0, 1fr)',
          gap: '32px',
          alignItems: 'start',
        }} className="shop-layout-grid">

          {/* Left Sidebar Filter Panel — category-specific filters */}
          <aside style={{
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-lg)',
            padding: '24px',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-sm)',
            position: 'sticky',
            top: STICKY_TOP,
            alignSelf: 'start',
            maxHeight: 'calc(100vh - var(--nav-height, 74px) - 32px)',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
          }} ref={mobileFilterRef} className={`hide-on-mobile-filter ${isMobileFilterOpen ? 'mobile-filter-open' : ''}`}>

            <div className="mobile-filter-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <span style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-forest)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SlidersHorizontal size={16} /> Filter {shopCatalog === 'plants' ? 'Plants' : shopCatalog === 'seeds' ? 'Seeds' : 'Pots'}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button onClick={resetFilters} style={{ fontSize: '0.76rem', color: 'var(--color-terracotta)', fontWeight: '600' }}>
                  Reset All
                </button>
                <button
                  onClick={() => setIsMobileFilterOpen(false)}
                  className="mobile-filter-close"
                  aria-label="Close filters"
                >
                  <X size={16} />
                </button>
              </span>
            </div>

            {/* ---------- PLANTS filters ---------- */}
            {shopCatalog === 'plants' && (
              <>
                {/* 1. Category */}
                <div style={{ marginBottom: '20px' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Category</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {(STATIC_CATEGORIES.concat(
                      (categoryCounts || [])
                        .filter(c => c.slug && !CATEGORY_SLUGS_REVERSE.has(c.slug) && !['seeds', 'pots'].includes(c.slug))
                        .map(c => ({ id: c.slug, label: c.name })),
                    )).map(cat => (
                      <button
                        key={cat.id}
                        onClick={() => setPf({ selectedCategory: cat.id })}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.82rem',
                          fontWeight: selectedCategory === cat.id ? '700' : '500',
                          color: selectedCategory === cat.id ? 'var(--color-forest)' : 'var(--color-charcoal)',
                          background: selectedCategory === cat.id ? 'var(--color-forest-pale)' : 'transparent',
                          textAlign: 'left'
                        }}
                      >
                        <span>{cat.label}</span>
                        {selectedCategory === cat.id && <Check size={14} color="var(--color-forest)" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Price Slider */}
                <div style={{ marginBottom: '20px', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label className="form-label" style={{ fontSize: '0.8rem', margin: 0 }}>Max Price</label>
                    <span style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                      ₹{maxPrice}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="200"
                    max="2000"
                    step="50"
                    value={maxPrice}
                    onChange={(e) => setPf({ maxPrice: Number(e.target.value) })}
                    style={{ width: '100%', accentColor: 'var(--color-forest)', cursor: 'pointer' }}
                  />
                </div>

                {/* 3. Sunlight Needs */}
                <div style={{ marginBottom: '20px', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Sunlight</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {[
                      { id: 'all', label: 'Any Sunlight' },
                      { id: 'low', label: 'Low / Ambient Light' },
                      { id: 'bright', label: 'Bright Indirect Light' },
                      { id: 'direct', label: 'Direct Sun (Balcony/Terrace)' },
                    ].map(lt => (
                      <button
                        key={lt.id}
                        onClick={() => setPf({ selectedLight: lt.id })}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.82rem',
                          fontWeight: selectedLight === lt.id ? '700' : '500',
                          color: selectedLight === lt.id ? 'var(--color-forest)' : 'var(--color-charcoal)',
                          background: selectedLight === lt.id ? 'var(--color-forest-pale)' : 'transparent',
                          textAlign: 'left'
                        }}
                      >
                        <span>{lt.label}</span>
                        {selectedLight === lt.id && <Check size={14} color="var(--color-forest)" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4. Care Level */}
                <div style={{ marginBottom: '20px', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Care Level</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {[
                      { id: 'all', label: 'Any' },
                      { id: 'easy', label: 'Easy Care' },
                      { id: 'unkillable', label: 'Unkillable Only' },
                    ].map(d => (
                      <button
                        key={d.id}
                        onClick={() => setPf({ selectedDifficulty: d.id })}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.82rem',
                          fontWeight: selectedDifficulty === d.id ? '700' : '500',
                          color: selectedDifficulty === d.id ? 'var(--color-forest)' : 'var(--color-charcoal)',
                          background: selectedDifficulty === d.id ? 'var(--color-forest-pale)' : 'transparent',
                          textAlign: 'left'
                        }}
                      >
                        <span>{d.label}</span>
                        {selectedDifficulty === d.id && <Check size={14} color="var(--color-forest)" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 5. Lifestyle & Climate Checkboxes */}
                <div style={{ paddingTop: '16px', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--color-charcoal)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={onlyPetFriendly}
                      onChange={(e) => setPf({ onlyPetFriendly: e.target.checked })}
                      style={{ accentColor: 'var(--color-forest)', width: '16px', height: '16px' }}
                    />
                    <span>🐾 Pet Safe Non-Toxic</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--color-charcoal)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={onlyAirPurifying}
                      onChange={(e) => setPf({ onlyAirPurifying: e.target.checked })}
                      style={{ accentColor: 'var(--color-forest)', width: '16px', height: '16px' }}
                    />
                    <span>🍃 NASA Air Purifier</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--color-charcoal)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={onlySummerHardy}
                      onChange={(e) => setPf({ onlySummerHardy: e.target.checked })}
                      style={{ accentColor: 'var(--color-forest)', width: '16px', height: '16px' }}
                    />
                    <span>☀️ Delhi Summer Survivor</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: onlyWishlisted ? 'var(--color-terracotta)' : 'var(--color-charcoal)', fontWeight: onlyWishlisted ? '700' : '400', cursor: 'pointer', paddingTop: '4px' }}>
                    <input
                      type="checkbox"
                      checked={onlyWishlisted}
                      onChange={(e) => setPf({ onlyWishlisted: e.target.checked })}
                      style={{ accentColor: 'var(--color-terracotta)', width: '16px', height: '16px' }}
                    />
                    <span>❤️ Saved in Wishlist ({wishlist.filter(id => plants.some(p => p.id === id)).length})</span>
                  </label>
                </div>
              </>
            )}

            {/* ---------- SEEDS filters ---------- */}
            {shopCatalog === 'seeds' && (
              <>
                <div style={{ marginBottom: '20px' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Seed Type</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {['All', 'Herbs', 'Vegetables', 'Flowers', 'Microgreens'].map(cat => (
                      <button
                        key={cat}
                        onClick={() => setSeedFilters(prev => ({ ...prev, category: cat }))}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.82rem',
                          fontWeight: seedFilters.category === cat ? '700' : '500',
                          color: seedFilters.category === cat ? 'var(--color-forest)' : 'var(--color-charcoal)',
                          background: seedFilters.category === cat ? 'var(--color-forest-pale)' : 'transparent',
                          textAlign: 'left'
                        }}
                      >
                        <span>{cat}</span>
                        {seedFilters.category === cat && <Check size={14} color="var(--color-forest)" />}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ paddingTop: '16px', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Sun size={14} /> Growing season & sunlight are shown on each seed pack.
                  </span>
                </div>
              </>
            )}

            {/* ---------- POTS filters ---------- */}
            {shopCatalog === 'pots' && (
              <>
                <div style={{ marginBottom: '20px' }}>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Material</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {[
                      { id: 'all', label: 'All Materials' },
                      { id: 'terracotta', label: 'Terracotta' },
                      { id: 'ceramic', label: 'Ceramic' },
                      { id: 'coco', label: 'Soil & Coco Blends' },
                      { id: 'iron', label: 'Metal Stands' },
                    ].map(m => (
                      <button
                        key={m.id}
                        onClick={() => setPotFilters(prev => ({ ...prev, material: m.id }))}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 8px',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.82rem',
                          fontWeight: potFilters.material === m.id ? '700' : '500',
                          color: potFilters.material === m.id ? 'var(--color-forest)' : 'var(--color-charcoal)',
                          background: potFilters.material === m.id ? 'var(--color-forest-pale)' : 'transparent',
                          textAlign: 'left'
                        }}
                      >
                        <span>{m.label}</span>
                        {potFilters.material === m.id && <Check size={14} color="var(--color-forest)" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ marginBottom: '20px', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label className="form-label" style={{ fontSize: '0.8rem', margin: 0 }}>Max Price</label>
                    <span style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                      ₹{potFilters.maxPrice}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="200"
                    max="2000"
                    step="50"
                    value={potFilters.maxPrice}
                    onChange={(e) => setPotFilters(prev => ({ ...prev, maxPrice: Number(e.target.value) }))}
                    style={{ width: '100%', accentColor: 'var(--color-forest)', cursor: 'pointer' }}
                  />
                </div>

                <div style={{ paddingTop: '16px', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <ShieldCheck size={14} /> Drainage & saucer compatibility are listed on each product.
                  </span>
                </div>
              </>
            )}

          </aside>

          {/* Right: Products Grid */}
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <span style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', fontWeight: '600' }}>
                Showing <strong>{results.length}</strong> {noun}{loading ? ' · loading…' : ''}
              </span>
            </div>

            {loading ? (
              <div style={{
                background: 'var(--bg-surface)',
                borderRadius: 'var(--radius-lg)',
                padding: '48px 24px',
                textAlign: 'center',
                border: '1px dashed var(--color-border)',
                color: 'var(--color-charcoal-muted)',
                fontSize: '0.9rem',
              }}>
                Loading {catalogLabel.toLowerCase()}…
              </div>
            ) : results.length > 0 ? (
              <div className="grid-cards">
                {results.map(plant => (
                  <ProductCard key={plant.id} plant={plant} />
                ))}
              </div>
            ) : (
              <div style={{
                background: 'var(--bg-surface)',
                borderRadius: 'var(--radius-lg)',
                padding: '48px 24px',
                textAlign: 'center',
                border: '1px dashed var(--color-border)'
              }}>
                <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>{catalogComingSoon ? '🌱' : '🌿'}</div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: 'var(--color-forest)' }}>
                  {loadError
                    ? 'Could not reach the NIVA API'
                    : noProductsForLocation
                      ? 'No products deliver to your location'
                      : catalogComingSoon || 'No exact match found'}
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginTop: '4px', maxWidth: '380px', margin: '4px auto 20px auto' }}>
                  {loadError
                    ? `Error: ${loadError}. Is the backend running (npm start inside backend/) on port 4000?`
                    : noProductsForLocation
                      ? `No vendor currently delivers ${catalogLabel.toLowerCase()} to ${currentSociety?.name}. Try another location to see what is available there.`
                      : catalogComingSoon
                        ? 'We are stocking this category from verified local vendors. Browse Plants in the meantime — new stock is added as it goes live.'
                        : 'Try loosening your filter parameters or search for general terms like "basil" or "terracotta".'}
                </p>
                {noProductsForLocation ? (
                  <button onClick={() => setIsLocationModalOpen(true)} className="btn btn-primary btn-sm">
                    Change location
                  </button>
                ) : !catalogComingSoon && (
                  <button onClick={resetFilters} className="btn btn-secondary btn-sm">
                    <RotateCcw size={14} /> Clear All Filters
                  </button>
                )}
              </div>
            )}
          </div>

        </div>

      </div>

      {/* Mobile filter scrim — taps outside the sheet close it */}
      {isMobileFilterOpen && (
        <div className="mobile-filter-overlay" onClick={() => setIsMobileFilterOpen(false)} />
      )}

      <style>{`
        @keyframes mobileFilterUp {
          from { transform: translateY(48px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        .mobile-filter-close { display: none; }
        .mobile-filter-overlay {          position: fixed;
          inset: 0;
          background: var(--bg-overlay);
          backdrop-filter: blur(4px);
          z-index: 1200;
        }
        @media (max-width: 860px) {
          .shop-layout-grid {
            grid-template-columns: 1fr !important;
          }
          .hide-on-mobile-filter {
            display: none !important;
          }
          .hide-on-mobile-filter.mobile-filter-open {
            display: block !important;
            position: fixed;
            left: 0;
            right: 0;
            bottom: 0;
            top: auto;
            z-index: 1201;
            border-radius: 20px 20px 0 0;
            max-height: 84vh;
            overflow-y: auto;
            padding-bottom: 32px;
            animation: mobileFilterUp 260ms ease forwards;
          }
          .mobile-filter-open .mobile-filter-head {
            position: sticky;
            top: 0;
            z-index: 2;
            background: var(--bg-surface);
            padding-top: 4px;
          }
          .mobile-filter-open .mobile-filter-close {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            border: 1px solid var(--color-border);
            background: var(--bg-surface);
            color: var(--color-charcoal);
            cursor: pointer;
          }
          .show-on-mobile-only {
            display: inline-flex !important;
          }
        }
      `}</style>
    </div>
  );
}

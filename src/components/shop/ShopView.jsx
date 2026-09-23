import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import ProductCard from './ProductCard';
import { 
  Search, 
  SlidersHorizontal, 
  X, 
  Sparkles, 
  Sun, 
  ShieldCheck, 
  Droplets, 
  Truck,
  RotateCcw,
  Check,
  Heart
} from 'lucide-react';

// Server category slug → shop-filter chip id. Additional server categories
// (loaded from the API) are appended to this list at runtime.
const CATEGORY_SLUGS = {
  indoor: 'indoor-plants',
  balcony: 'outdoor-plants',
  'low-light': 'indoor-plants',
  flowering: 'flowering-plants',
  beginner: 'indoor-plants',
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

export default function ShopView() {
  const { searchQuery, setSearchQuery, wishlist, setIsWishlistOpen } = useGarden();

  // Filters State
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [maxPrice, setMaxPrice] = useState(2000);
  const [selectedLight, setSelectedLight] = useState('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState('all');
  const [onlyPetFriendly, setOnlyPetFriendly] = useState(false);
  const [onlyAirPurifying, setOnlyAirPurifying] = useState(false);
  const [onlySummerHardy, setOnlySummerHardy] = useState(false);
  const [onlyWishlisted, setOnlyWishlisted] = useState(false);
  const [sortBy, setSortBy] = useState('popular'); // 'popular' | 'price-low' | 'price-high' | 'rating'

  // Mobile Filter Drawer Toggle
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const mobileFilterRef = useRef(null);
  useEffect(() => {
    if (isMobileFilterOpen && mobileFilterRef.current) {
      mobileFilterRef.current.scrollTop = 0;
    }
  }, [isMobileFilterOpen]);

  // Server data
  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [categoryCounts, setCategoryCounts] = useState(null);

  // Fetch from the real backend whenever search/category/price/sort change.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    api.browsePlants({
      search: searchQuery || undefined,
      // 'all' is a UI pseudo-category meaning "no filter" — never send it,
      // the backend would otherwise compare c.slug='all' and return zero rows.
      category: selectedCategory === 'all' ? undefined : (CATEGORY_SLUGS[selectedCategory] || selectedCategory),
      maxPrice: maxPrice < 2000 ? maxPrice : undefined,
      sort: SORT_PARAMS[sortBy],
      pageSize: 60,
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
  }, [searchQuery, selectedCategory, maxPrice, sortBy]);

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

  // Client-side refinements for attribute-based filters the API list
  // endpoint does not expose (light/difficulty/pet/air/summer/wishlist).
  const filteredPlants = useMemo(() => {
    return plants.filter(plant => {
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
      if (onlyAirPurifying && !plant.airPurifying) return false;
      if (onlySummerHardy && !plant.delhiSummerHardy) return false;
      if (onlyWishlisted && !wishlist.includes(plant.id)) return false;

      return true;
    });
  }, [plants, selectedLight, selectedDifficulty, onlyPetFriendly, onlyAirPurifying, onlySummerHardy, onlyWishlisted, wishlist]);

  const resetFilters = () => {
    setSelectedCategory('all');
    setMaxPrice(2000);
    setSelectedLight('all');
    setSelectedDifficulty('all');
    setOnlyPetFriendly(false);
    setOnlyAirPurifying(false);
    setOnlySummerHardy(false);
    setOnlyWishlisted(false);
    setSortBy('popular');
    setSearchQuery('');
  };

  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container">
        
        {/* Header Bar */}
        <div style={{ marginBottom: '28px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-terracotta)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Urban Living Catalog
              </span>
              <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.4rem', color: 'var(--color-forest)', lineHeight: '1.15', marginTop: '4px' }}>
                Discover Urban Plants
              </h1>
              <p style={{ fontSize: '0.9rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
                Potted in nutrient-rich organic soil, delivered directly to your society tower.
              </p>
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
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  style={{ background: 'transparent', border: 'none', outline: 'none', fontSize: '0.84rem', fontWeight: '700', color: 'var(--color-forest)', cursor: 'pointer' }}
                >
                  <option value="popular">Most Popular</option>
                  <option value="rating">Highest Rated</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                </select>
              </div>
            </div>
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
              marginTop: '16px'
            }}>
              <span>Filtering for: <strong>"{searchQuery}"</strong></span>
              <button onClick={() => setSearchQuery('')} style={{ padding: 0, display: 'flex' }}>
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        {/* Layout: Sidebar Filters + Products Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '260px 1fr',
          gap: '32px',
          alignItems: 'flex-start'
        }} className="shop-layout-grid">

          {/* Left Sidebar Filter Panel */}
          <aside style={{
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-lg)',
            padding: '24px',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-sm)',
            position: 'sticky',
            top: '90px'
          }} ref={mobileFilterRef} className={`hide-on-mobile-filter ${isMobileFilterOpen ? 'mobile-filter-open' : ''}`}>

            <div className="mobile-filter-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <span style={{ fontWeight: '700', fontSize: '0.95rem', color: 'var(--color-forest)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SlidersHorizontal size={16} /> Filter Results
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

            {/* 1. Category */}
            <div style={{ marginBottom: '20px' }}>
              <label className="form-label" style={{ fontSize: '0.8rem' }}>Category</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {(STATIC_CATEGORIES.concat(
                  (categoryCounts || [])
                    .filter(c => c.slug && !CATEGORY_SLUGS_REVERSE.has(c.slug))
                    .map(c => ({ id: c.slug, label: c.name })),
                )).map(cat => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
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
                onChange={(e) => setMaxPrice(Number(e.target.value))}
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
                    onClick={() => setSelectedLight(lt.id)}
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

            {/* 4. Lifestyle & Climate Checkboxes */}
            <div style={{ paddingTop: '16px', borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--color-charcoal)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={onlyPetFriendly}
                  onChange={(e) => setOnlyPetFriendly(e.target.checked)}
                  style={{ accentColor: 'var(--color-forest)', width: '16px', height: '16px' }}
                />
                <span>🐾 Pet Safe Non-Toxic</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--color-charcoal)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={onlyAirPurifying}
                  onChange={(e) => setOnlyAirPurifying(e.target.checked)}
                  style={{ accentColor: 'var(--color-forest)', width: '16px', height: '16px' }}
                />
                <span>🍃 NASA Air Purifier</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--color-charcoal)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={onlySummerHardy}
                  onChange={(e) => setOnlySummerHardy(e.target.checked)}
                  style={{ accentColor: 'var(--color-forest)', width: '16px', height: '16px' }}
                />
                <span>☀️ Delhi Summer Survivor</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: onlyWishlisted ? 'var(--color-terracotta)' : 'var(--color-charcoal)', fontWeight: onlyWishlisted ? '700' : '400', cursor: 'pointer', paddingTop: '4px' }}>
                <input
                  type="checkbox"
                  checked={onlyWishlisted}
                  onChange={(e) => setOnlyWishlisted(e.target.checked)}
                  style={{ accentColor: 'var(--color-terracotta)', width: '16px', height: '16px' }}
                />
                <span>❤️ Saved in Wishlist ({wishlist.filter(id => plants.some(p => p.id === id)).length})</span>
              </label>
            </div>

          </aside>

          {/* Right: Products Grid */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <span style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', fontWeight: '600' }}>
                Showing <strong>{filteredPlants.length}</strong> plants{loading ? ' · loading…' : ''}
              </span>
            </div>

            {filteredPlants.length > 0 ? (
              <div className="grid-cards">
                {filteredPlants.map(plant => (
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
                <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>🌿</div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: 'var(--color-forest)' }}>
                  {loadError ? 'Could not reach the NIVA API' : 'No exact plant match found'}
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginTop: '4px', maxWidth: '380px', margin: '4px auto 20px auto' }}>
                  {loadError
                    ? `Error: ${loadError}. Is the backend running (npm start inside server/) on port 4000?`
                    : 'Try loosening your filter parameters or search for general terms like "indoor" or "balcony".'}
                </p>
                <button onClick={resetFilters} className="btn btn-secondary btn-sm">
                  <RotateCcw size={14} /> Clear All Filters
                </button>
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

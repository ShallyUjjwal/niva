import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import ProductCard from '../shop/ProductCard';
import { ArrowRight, Flame } from 'lucide-react';

export default function TrendingSection() {
  const { setActiveTab } = useGarden();
  const [activeFilter, setActiveFilter] = useState('all');
  const [plants, setPlants] = useState([]);
  const [loadError, setLoadError] = useState(false);

  // Real popular plants from the catalog (same endpoint & mapping as
  // ShopView). No mock fallback: if the catalog can't load, the section
  // simply doesn't render rather than showing fake data on the homepage.
  useEffect(() => {
    let cancelled = false;
    api.browsePlants({ sort: 'popular', pageSize: 16 })
      .then(res => {
        if (cancelled) return;
        const mapped = (res.plants || []).map(r => ({
          ...r,
          ...r.attributes,
          gallery: (r.images || []).map(i => i.url).filter(Boolean),
          vendor: r.vendorName,
          vendorSlug: r.vendorSlug,
        }));
        setPlants(mapped);
      })
      .catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; };
  }, []);

  const filterTabs = [
    { id: 'all', label: 'All Trending' },
    { id: 'balcony', label: 'Balcony Best' },
    { id: 'low-light', label: 'Low Light Champions' },
    { id: 'pet-friendly', label: 'Pet Safe 🐾' },
    { id: 'flowering', label: 'Fragrant Blooms 🌸' },
  ];

  const filteredPlants = plants.filter(plant => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'balcony') return plant.category === 'balcony' || (plant.suitableFor || []).includes('Balcony');
    if (activeFilter === 'low-light') return plant.category === 'low-light' || plant.difficulty === 'Unkillable';
    if (activeFilter === 'pet-friendly') return plant.petFriendly;
    if (activeFilter === 'flowering') return plant.category === 'flowering';
    return true;
  }).slice(0, 4);

  // Nothing to show (catalog unreachable or empty) — no fake homepage block.
  if (loadError || plants.length === 0) return null;

  return (
    <section style={{ padding: '36px 0 48px 0' }}>
      <div className="container">
        
        {/* Header */}
        <div className="section-header">
          <div>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-terracotta)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Flame size={15} color="var(--color-terracotta)" /> Popular in Indian Apartments
            </span>
            <h2 className="section-title" style={{ marginTop: '4px' }}>
              Trending Plants
            </h2>
            <p className="section-subtitle">
              Chosen to thrive in city apartment micro-climates without special equipment.
            </p>
          </div>

          {/* Filter Pills */}
          <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
            {filterTabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id)}
                className={`filter-chip ${activeFilter === tab.id ? 'active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Product Cards Grid */}
        <div className="grid-cards">
          {filteredPlants.map(plant => (
            <ProductCard key={plant.id} plant={plant} />
          ))}
        </div>

        {/* Bottom CTA */}
        <div style={{ textAlign: 'center', marginTop: '36px' }}>
          <button
            onClick={() => setActiveTab('shop')}
            className="btn btn-secondary btn-lg"
          >
            Explore All Plants <ArrowRight size={18} />
          </button>
        </div>

      </div>
    </section>
  );
}

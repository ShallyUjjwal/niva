import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { PLANTS_DATA } from '../../data/mockData';
import ProductCard from '../shop/ProductCard';
import { ArrowRight, Flame } from 'lucide-react';

export default function TrendingSection() {
  const { setActiveTab } = useGarden();
  const [activeFilter, setActiveFilter] = useState('all');

  const filterTabs = [
    { id: 'all', label: 'All Trending' },
    { id: 'balcony', label: 'Balcony Best' },
    { id: 'low-light', label: 'Low Light Champions' },
    { id: 'pet-friendly', label: 'Pet Safe 🐾' },
    { id: 'flowering', label: 'Fragrant Blooms 🌸' },
  ];

  const filteredPlants = PLANTS_DATA.filter(plant => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'balcony') return plant.category === 'balcony' || plant.suitableFor.includes('Balcony');
    if (activeFilter === 'low-light') return plant.category === 'low-light' || plant.difficulty === 'Unkillable';
    if (activeFilter === 'pet-friendly') return plant.petFriendly;
    if (activeFilter === 'flowering') return plant.category === 'flowering';
    return true;
  }).slice(0, 4);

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
              Trending Plants Near You
            </h2>
            <p className="section-subtitle">
              Verified to thrive in city apartment micro-climates without special equipment.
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
            Explore All 60+ Plants <ArrowRight size={18} />
          </button>
        </div>

      </div>
    </section>
  );
}

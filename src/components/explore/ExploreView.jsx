import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { PLANTS_DATA, GARDEN_INSPO_LOOKBOOKS, SERVICES_DATA } from '../../data/mockData';
import ProductCard from '../shop/ProductCard';
import { Sparkles, Compass, ArrowRight, Flame, MapPin, Wrench } from 'lucide-react';

export default function ExploreView() {
  const { setActiveTab, setSearchQuery, setSelectedInspoModal, setActiveServiceForBooking, setIsBookingModalOpen } = useGarden();
  const [selectedTag, setSelectedTag] = useState('All');

  const trendingTags = [
    'All',
    'Balcony Jungle',
    'Monsoon Plants',
    'Beginner Plants',
    'Delhi Summer Survivors',
    'Small Space Gardens',
    'Plants Under ₹499',
  ];

  const handleTagClick = (tag) => {
    setSelectedTag(tag);
    if (tag === 'Plants Under ₹499') {
      setSearchQuery('');
    }
  };

  const filteredPlants = PLANTS_DATA.filter(p => {
    if (selectedTag === 'All') return true;
    if (selectedTag === 'Balcony Jungle') return p.category === 'balcony' || p.suitableFor.includes('Balcony');
    if (selectedTag === 'Monsoon Plants') return p.monsoonLover;
    if (selectedTag === 'Beginner Plants') return p.difficulty === 'Easy' || p.difficulty === 'Unkillable';
    if (selectedTag === 'Delhi Summer Survivors') return p.delhiSummerHardy;
    if (selectedTag === 'Small Space Gardens') return p.size === 'Small' || p.size === 'Small to Medium';
    if (selectedTag === 'Plants Under ₹499') return p.price <= 499;
    return true;
  });

  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container">
        
        {/* Header */}
        <div style={{ marginBottom: '32px' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-terracotta)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Compass size={14} /> Unified Urban Discovery
          </span>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.5rem', color: 'var(--color-forest)', lineHeight: '1.15', marginTop: '4px' }}>
            Explore Green Living
          </h1>
          <p style={{ fontSize: '0.95rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
            A fusion of trending Indian apartment products, Pinterest lookbooks, and gardener services.
          </p>

          {/* Trending Pills */}
          <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '6px', marginTop: '20px' }}>
            {trendingTags.map(tag => (
              <button
                key={tag}
                onClick={() => handleTagClick(tag)}
                className={`filter-chip ${selectedTag === tag ? 'active' : ''}`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Section 1: Curated Plants Grid */}
        <div style={{ marginBottom: '48px' }}>
          <div className="section-header">
            <div>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)' }}>
                Plants Matching "{selectedTag}"
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)' }}>
                Showing {filteredPlants.length} curated varieties
              </p>
            </div>
            <button onClick={() => setActiveTab('shop')} className="btn btn-secondary btn-sm">
              View Entire Catalog <ArrowRight size={14} />
            </button>
          </div>

          <div className="grid-cards">
            {filteredPlants.slice(0, 6).map(plant => (
              <ProductCard key={plant.id} plant={plant} />
            ))}
          </div>
        </div>

        {/* Section 2: Lookbooks Teaser */}
        <div style={{ marginBottom: '48px', background: 'var(--bg-surface-subtle)', padding: '36px', borderRadius: 'var(--radius-xl)', border: '1px solid var(--color-border)' }}>
          <div className="section-header">
            <div>
              <span className="badge badge-terracotta" style={{ marginBottom: '6px' }}>Visual Inspiration</span>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)' }}>
                Apartment Garden Transformations
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)' }}>
                Real balconies in Noida, Delhi, Gurugram & Bengaluru. Click to shop the entire look.
              </p>
            </div>
            <button onClick={() => setActiveTab('inspo')} className="btn btn-primary btn-sm">
              Browse Lookbooks <ArrowRight size={14} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '20px' }}>
            {GARDEN_INSPO_LOOKBOOKS.slice(0, 3).map(inspo => (
              <div
                key={inspo.id}
                onClick={() => setSelectedInspoModal(inspo)}
                className="card-base"
                style={{ cursor: 'pointer', overflow: 'hidden' }}
              >
                <div style={{ height: '200px', overflow: 'hidden', position: 'relative' }}>
                  <img src={inspo.image} alt={inspo.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <span className="badge badge-glass" style={{ position: 'absolute', top: '10px', left: '10px' }}>
                    <MapPin size={11} color="var(--color-terracotta)" /> {inspo.location.split(',')[0]}
                  </span>
                </div>
                <div style={{ padding: '16px' }}>
                  <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-forest)', lineHeight: '1.2' }}>
                    {inspo.title}
                  </h4>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid var(--color-border)' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                      ₹{inspo.discountedBundlePrice} Complete
                    </span>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-terracotta)', fontWeight: '700' }}>
                      Shop Look →
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Section 3: On-Demand Services */}
        <div>
          <div className="section-header">
            <div>
              <span className="badge badge-forest" style={{ marginBottom: '6px' }}>Doorstep Malis</span>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)' }}>
                Popular Gardening Services
              </h3>
            </div>
            <button onClick={() => setActiveTab('services')} className="btn btn-secondary btn-sm">
              All Services <ArrowRight size={14} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '20px' }}>
            {SERVICES_DATA.slice(0, 3).map(service => (
              <div key={service.id} className="card-base" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <span className="badge badge-forest" style={{ fontSize: '0.7rem' }}>{service.badge}</span>
                  <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-forest)', marginTop: '8px' }}>
                    {service.title}
                  </h4>
                  <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
                    {service.subtitle}
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--color-border)' }}>
                  <span style={{ fontWeight: '800', color: 'var(--color-forest)' }}>₹{service.price}</span>
                  <button
                    onClick={() => {
                      setActiveServiceForBooking(service);
                      setIsBookingModalOpen(true);
                    }}
                    className="btn btn-primary btn-sm"
                  >
                    Book Slot
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}

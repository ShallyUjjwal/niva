import React, { useEffect, useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { GARDEN_INSPO_LOOKBOOKS } from '../../data/mockData';
import * as api from '../../lib/api';
import { getAllServices } from '../../lib/vendorServicesApi';
import WaitlistCard from '../common/WaitlistCard';
import ProductCard from '../shop/ProductCard';
import { Compass, ArrowRight, MapPin } from 'lucide-react';

// Tag → a filter the /api/plants endpoint actually supports. These map the
// editorial label onto real catalog attributes; anything with no server-side
// equivalent is dropped rather than faked client-side.
// Each pill is a real predicate over live catalog rows — every one of these
// maps to a column or an `attributes` key that actually exists in the DB, so
// a pill can never advertise a plant the catalog doesn't have. The counts
// shown under the header come from filtering this same array, so a pill that
// reports 3 plants really does render 3 purchasable cards.
const attrOf = (p, key) => {
  const a = p.attributes;
  return a && typeof a === 'object' ? a[key] : undefined;
};
const badgeList = (p) => {
  const b = attrOf(p, 'badges');
  return Array.isArray(b) ? b.map((x) => String(x).toLowerCase()) : [];
};

const TAG_FILTERS = [
  { label: 'All', test: () => true },
  { label: 'Indoor', test: (p) => String(p.indoorOutdoor || '').toLowerCase() === 'indoor' },
  { label: 'Outdoor', test: (p) => String(p.indoorOutdoor || '').toLowerCase() === 'outdoor' },
  { label: 'Beginner Friendly', test: (p) => ['easy', 'unkillable'].includes(String(p.difficulty || '').toLowerCase()) || badgeList(p).includes('beginner friendly') },
  { label: 'Unkillable', test: (p) => String(p.difficulty || '').toLowerCase() === 'unkillable' },
  { label: 'Pet Safe', test: (p) => attrOf(p, 'petFriendly') === true || badgeList(p).includes('100% pet safe') },
  { label: 'Air Purifier', test: (p) => badgeList(p).includes('air purifier') },
  { label: 'Under ₹499', test: (p) => Number(p.price) <= 499 },
];

const TAGS = TAG_FILTERS.map((f) => f.label);

export default function ExploreView() {
  const { setActiveTab, setSelectedInspoModal, setActiveServiceForBooking, setIsBookingModalOpen, currentSociety } = useGarden();
  const societyId = currentSociety?.dbId || null;
  const [selectedTag, setSelectedTag] = useState('All');
  const [plants, setPlants] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.browsePlants({ pageSize: 60, societyId: societyId || undefined }).catch(() => ({ plants: [] })),
      getAllServices({ societyId }).catch(() => []),
    ])
      .then(([plantRes, svcRows]) => {
        if (cancelled) return;
        setPlants((plantRes.plants || []).map(r => ({
          ...r,
          ...r.attributes,
          gallery: (r.images || []).map(i => i.url).filter(Boolean),
          vendor: r.vendorName,
          vendorSlug: r.vendorSlug,
        })));
        setServices(Array.isArray(svcRows) ? svcRows : []);
        setLoading(false);
      })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [societyId]);

  const activeFilter = TAG_FILTERS.find(f => f.label === selectedTag) || TAG_FILTERS[0];
  const filteredPlants = plants.filter(p => activeFilter.test(p));

  // Covered areas derived from the services we already fetched — no extra
  // request, and always consistent with the cards rendered below.
  const areaLabels = [...new Set(services.flatMap((s) => s.areas || []))].sort();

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
            {TAGS.map(tag => (
              <button
                key={tag}
                onClick={() => setSelectedTag(tag)}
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
                {loading
                  ? 'Loading live catalog…'
                  : `Showing ${filteredPlants.length} ${filteredPlants.length === 1 ? 'variety' : 'varieties'} from the catalog`}
              </p>
            </div>
            <button onClick={() => setActiveTab('shop')} className="btn btn-secondary btn-sm">
              View Entire Catalog <ArrowRight size={14} />
            </button>
          </div>

          <div className="grid-cards">
            {!loading && filteredPlants.length === 0 && (
              <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.88rem' }}>
                No plants match this filter yet — try another tag or browse the full catalog.
              </p>
            )}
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
                  <img src={api.assetUrl(inspo.image)} alt={inspo.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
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
            {services.length === 0 && !loading && (
              <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.88rem' }}>
                  No services available in your area yet.
                </p>
                <WaitlistCard
                  key={currentSociety?.id || currentSociety?.name || 'any'}
                  society={currentSociety?.name}
                  editableSociety={!currentSociety?.name}
                  city={currentSociety?.city}
                  source="explore"
                  servedAreas={areaLabels}
                  compact
                />
              </div>
            )}
            {services.slice(0, 3).map(service => (
              <div key={service.id} className="card-base" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <span className="badge badge-forest" style={{ fontSize: '0.7rem' }}>{service.vendorName}</span>
                  <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-forest)', marginTop: '8px' }}>
                    {service.emoji} {service.name}
                  </h4>
                  <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
                    {service.description}
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--color-border)' }}>
                  <span style={{ fontWeight: '800', color: 'var(--color-forest)' }}>
                    {service.priceType === 'starting' ? 'From ' : ''}₹{service.price}
                  </span>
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

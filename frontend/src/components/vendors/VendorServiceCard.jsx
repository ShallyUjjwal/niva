// VendorServiceCard — one service in a vendor storefront's Services section (§1).
// Displays only vendor-configured data: name, description, price, duration,
// service type, area, availability and rating. CTA handled by the parent.
import { Clock, MapPin, Star, Home, Monitor, Store } from 'lucide-react';
import { assetUrl } from '../../lib/api';

const TYPE_META = {
  home_visit: { label: 'Home visit', icon: Home },
  online: { label: 'Online', icon: Monitor },
  store: { label: 'At store', icon: Store },
};

export default function VendorServiceCard({ service, onBook }) {
  const typeMeta = TYPE_META[service.serviceType] || TYPE_META.home_visit;
  const TypeIcon = typeMeta.icon;

  return (
    <div className="card-base" style={{
      padding: '18px 20px',
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
      height: '100%',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
        {/* Service image/icon — vendor photo wins over the catalog emoji */}
        {service.imageUrl ? (
          <img
            src={assetUrl(service.imageUrl)}
            alt=""
            style={{ width: '46px', height: '46px', borderRadius: '12px', objectFit: 'cover', flexShrink: 0 }}
          />
        ) : (
          <div style={{
            width: '46px', height: '46px', borderRadius: '12px',
            background: 'rgba(24,58,42,0.08)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', fontSize: '22px', flexShrink: 0,
          }}>
            {service.emoji}
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.02rem', color: 'var(--color-forest)', margin: 0 }}>
            {service.name}
          </h4>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', margin: '4px 0 0', lineHeight: 1.45 }}>
            {service.description}
          </p>
        </div>
      </div>

      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: '6px 14px',
        fontSize: '0.74rem', color: 'var(--color-charcoal-muted)',
      }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <Clock size={12} /> {service.durationLabel}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <TypeIcon size={12} /> {typeMeta.label}
        </span>
        {service.vendorArea && (
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <MapPin size={12} /> {service.vendorArea}
          </span>
        )}
        {service.reviewsCount > 0 && (
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Star size={12} fill="#D4A373" color="#D4A373" /> {service.rating} ({service.reviewsCount})
          </span>
        )}
      </div>

      <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', paddingTop: '6px' }}>
        <div>
          <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.12rem', fontWeight: 700, color: 'var(--color-forest)' }}>
            ₹{Number(service.price).toLocaleString('en-IN')}
          </span>
          {service.priceType === 'starting' && (
            <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', marginLeft: 3 }}>onwards</span>
          )}
          {service.priceType === 'fixed' && service.serviceType === 'home_visit' && (
            <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', marginLeft: 3 }}>/ visit</span>
          )}
        </div>
        <button
          onClick={onBook}
          className="btn btn-primary btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', fontSize: '0.8rem' }}
        >
          Book Service
        </button>
      </div>
    </div>
  );
}

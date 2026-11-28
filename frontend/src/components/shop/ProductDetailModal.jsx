import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import ScaleViewer from '../common/ScaleViewer';
import { assetUrl } from '../../lib/api';
import { 
  X, 
  Star, 
  Heart, 
  ShoppingBag, 
  Truck, 
  ShieldCheck, 
  Sun, 
  Droplets, 
  Sparkles, 
  Plus, 
  Minus,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

export default function ProductDetailModal() {
  const { 
    selectedPlantModal, 
    setSelectedPlantModal, 
    addToCart,    wishlist,
    toggleWishlist,
    buyNow
  } = useGarden();

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);

  if (!selectedPlantModal) return null;

  const plant = selectedPlantModal;
  const isWishlisted = wishlist.includes(plant.id);
  const gallery = plant.gallery || [plant.image];

  const handleAddToCart = () => {
    addToCart(plant, quantity, 'plant');
  };

  const handleBuyNow = () => {
    setSelectedPlantModal(null);
    // Auth-gated: guests get the login modal with this product + quantity
    // parked; after sign-in they land back on checkout with it in cart.
    buyNow(plant, quantity);
  };

  return (
    <div className="modal-overlay" onClick={() => setSelectedPlantModal(null)}>
      <div 
        className="modal-content modal-content-xl" 
        onClick={(e) => e.stopPropagation()}
        style={{ padding: '0', overflow: 'hidden' }}
      >
        {/* Close Button */}
        <button
          onClick={() => setSelectedPlantModal(null)}
          style={{
            position: 'absolute',
            top: '20px',
            right: '20px',
            width: '38px',
            height: '38px',
            borderRadius: '50%',
            background: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10,
            boxShadow: 'var(--shadow-md)'
          }}
        >
          <X size={20} color="var(--color-charcoal)" />
        </button>

        <div style={{
          display: 'grid',
          gridTemplateColumns: '1.15fr 1fr',
          minHeight: '620px',
        }} className="modal-product-grid">

          {/* Left: Gallery & Scale Visualizer */}
          <div style={{
            background: 'var(--bg-surface-subtle)',
            padding: '36px',
            borderRight: '1px solid var(--color-border)',
            overflowY: 'auto',
            maxHeight: '85vh'
          }}>
            {/* Main Featured Image */}
            <div style={{
              position: 'relative',
              borderRadius: 'var(--radius-lg)',
              overflow: 'hidden',
              background: '#FFFFFF',
              height: '380px',
              boxShadow: 'var(--shadow-sm)',
              marginBottom: '16px'
            }}>
              <img
                src={assetUrl(gallery[activeImageIndex] || plant.image)}
                alt={plant.name}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            </div>

            {/* Gallery Thumbnails */}
            {gallery.length > 1 && (
              <div style={{ display: 'flex', gap: '10px', marginBottom: '24px' }}>
                {gallery.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveImageIndex(idx)}
                    style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: 'var(--radius-sm)',
                      overflow: 'hidden',
                      border: `2px solid ${activeImageIndex === idx ? 'var(--color-forest)' : 'transparent'}`,
                      padding: '2px',
                      background: '#FFF'
                    }}
                  >
                    <img src={assetUrl(img)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '4px' }} />
                  </button>
                ))}
              </div>
            )}

            {/* Signature Spec #13: "How Big Will It Actually Be?" Scale Viewer */}
            <ScaleViewer plant={plant} />
          </div>

          {/* Right: Product Details, Care Guidelines & Purchase Controls */}
          <div style={{
            padding: '36px 32px',
            overflowY: 'auto',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between'
          }}>
            <div>
              {/* Badges */}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
                {plant.badges?.map((badge, idx) => (
                  <span key={idx} className="badge badge-forest">{badge}</span>
                ))}
                {plant.petFriendly && <span className="badge badge-sage">100% Pet Safe</span>}
                {plant.airPurifying && <span className="badge badge-gold">NASA Air Filter</span>}
              </div>

              {/* Title & Botanical name */}
              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.1rem', color: 'var(--color-forest)', lineHeight: '1.2' }}>
                {plant.name}
              </h2>
              {plant.botanicalName && (
                <div style={{ fontSize: '0.9rem', fontStyle: 'italic', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                  {plant.botanicalName} {plant.hindiName ? `(${plant.hindiName})` : ''}
                </div>
              )}

              {/* Rating & Reviews */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '14px 0' }}>
                <div style={{ display: 'flex', color: '#D4A373' }}>
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} size={15} fill={i < Math.floor(plant.rating) ? '#D4A373' : 'none'} color="#D4A373" />
                  ))}
                </div>
                <span style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-forest)' }}>
                  {plant.rating}
                </span>
                <span style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-light)' }}>
                  ({plant.reviewsCount} customer reviews)
                </span>
              </div>

              {/* Price & Delivery Notice */}
              <div style={{
                background: 'var(--bg-surface-subtle)',
                padding: '14px 18px',
                borderRadius: 'var(--radius-md)',
                margin: '18px 0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                    <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                      ₹{plant.price}
                    </span>
                    {plant.originalPrice && (
                      <span style={{ fontSize: '1.05rem', color: 'var(--color-charcoal-light)', textDecoration: 'line-through' }}>
                        ₹{plant.originalPrice}
                      </span>
                    )}
                    <span className="badge badge-terracotta">
                      {Math.round(((plant.originalPrice - plant.price) / plant.originalPrice) * 100)}% OFF
                    </span>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-muted)' }}>
                    Potted in 6" planter with nutrient potting soil
                  </span>
                </div>

                <div style={{ textAlign: 'right', fontSize: '0.8rem', color: 'var(--color-success)', fontWeight: '700' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Truck size={14} /> In Stock
                  </div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', fontWeight: '400' }}>
                    {plant.deliveryEstimate || 'Delivery tomorrow'}
                  </span>
                </div>
              </div>

              {/* Plant Description */}
              <p style={{ fontSize: '0.9rem', color: 'var(--color-charcoal)', lineHeight: '1.55', marginBottom: '24px' }}>
                {plant.description}
              </p>

              {/* Spec #12: Plant Information Matrix */}
              <div style={{ marginBottom: '24px' }}>
                <h4 style={{ fontSize: '0.88rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '12px' }}>
                  Essential Care Guide
                </h4>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div style={{ padding: '10px 12px', background: 'var(--bg-surface-subtle)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', fontWeight: '700' }}>Light</span>
                    <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-forest)', marginTop: '2px' }}>
                      {plant.light}
                    </div>
                  </div>

                  <div style={{ padding: '10px 12px', background: 'var(--bg-surface-subtle)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', fontWeight: '700' }}>Water</span>
                    <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-forest)', marginTop: '2px' }}>
                      {plant.water}
                    </div>
                  </div>

                  <div style={{ padding: '10px 12px', background: 'var(--bg-surface-subtle)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', fontWeight: '700' }}>Difficulty</span>
                    <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-forest)', marginTop: '2px' }}>
                      {plant.difficulty}
                    </div>
                  </div>

                  <div style={{ padding: '10px 12px', background: 'var(--bg-surface-subtle)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)' }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', fontWeight: '700' }}>Pet Safety</span>
                    <div style={{ fontSize: '0.85rem', fontWeight: '700', color: plant.petFriendly ? 'var(--color-success)' : 'var(--color-terracotta)', marginTop: '2px' }}>
                      {plant.petFriendly ? '✓ 100% Pet Friendly' : '⚠️ Keep away from pets'}
                    </div>
                  </div>
                </div>

                {/* Suitable for spaces */}
                {plant.suitableFor && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-muted)', fontWeight: '600', marginRight: '4px' }}>Suitable for:</span>
                    {plant.suitableFor.map((room, idx) => (
                      <span key={idx} style={{ fontSize: '0.75rem', background: 'rgba(24, 58, 42, 0.06)', padding: '2px 8px', borderRadius: '4px', color: 'var(--color-forest)' }}>
                        {room}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions Row: Quantity, Add to Cart & Buy Now */}
            <div style={{ paddingTop: '20px', borderTop: '1px solid var(--color-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '14px' }}>
                {/* Quantity Stepper */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--bg-surface)'
                }}>
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Minus size={14} />
                  </button>
                  <span style={{ width: '32px', textAlign: 'center', fontWeight: '700', fontSize: '0.9rem' }}>
                    {quantity}
                  </span>
                  <button
                    onClick={() => setQuantity(quantity + 1)}
                    style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {/* Add to Cart */}
                <button
                  onClick={handleAddToCart}
                  className="btn btn-secondary"
                  style={{ flex: 1, padding: '12px 18px' }}
                >
                  <ShoppingBag size={17} /> Add to Cart
                </button>

                {/* Wishlist */}
                <button
                  onClick={() => toggleWishlist(plant.id)}
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: 'var(--radius-full)',
                    border: '1px solid var(--color-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--bg-surface)'
                  }}
                >
                  <Heart size={18} color={isWishlisted ? '#E63946' : '#5C5C5C'} fill={isWishlisted ? '#E63946' : 'none'} />
                </button>
              </div>

              {/* Direct Buy Now button */}
              <button
                onClick={handleBuyNow}
                className="btn btn-primary"
                style={{ width: '100%', padding: '14px 20px', fontSize: '1rem' }}
              >
                Instant Buy Now (₹{plant.price * quantity})
              </button>
            </div>

          </div>

        </div>
      </div>

      <style>{`
        @media (max-width: 860px) {
          .modal-product-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

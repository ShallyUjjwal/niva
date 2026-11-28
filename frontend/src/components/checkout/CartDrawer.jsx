import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { assetUrl } from '../../lib/api';
import { 
  X, 
  Trash2, 
  Plus, 
  Minus, 
  ShoppingBag, 
  Truck, 
  Sparkles, 
  ShieldCheck, 
  ArrowRight,
  RotateCcw
} from 'lucide-react';

export default function CartDrawer() {
  const { 
    isCartOpen, 
    setIsCartOpen, 
    cart, 
    removeFromCart, 
    updateCartQty, 
    clearCart, 
    cartSubtotal, 
    cartDiscount, 
    cartDeliveryFee, 
    cartTotal, 
    cartCount,
    requestCheckout,
    setActiveTab 
  } = useGarden();

  if (!isCartOpen) return null;

  // Auth-gated: guests get the login modal with the cart preserved; after a
  // successful sign-in checkout re-opens automatically (see GardenContext).
  const handleCheckoutClick = () => requestCheckout();

  const freeDeliveryThreshold = 1499;
  const progressToFreeDelivery = Math.min(100, (cartSubtotal / freeDeliveryThreshold) * 100);

  return (
    <>
      {/* Backdrop */}
      <div className="drawer-overlay" onClick={() => setIsCartOpen(false)} />

      {/* Slide-in Drawer Container */}
      <div className="drawer-container">
        
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-surface)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShoppingBag size={20} color="var(--color-forest)" />
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)' }}>
              Green Cart ({cartCount})
            </h3>
          </div>

          <button onClick={() => setIsCartOpen(false)} style={{ padding: '6px' }}>
            <X size={20} color="var(--color-charcoal-light)" />
          </button>
        </div>

        {/* Free Delivery Progress Meter */}
        <div style={{
          background: 'var(--color-forest-pale)',
          padding: '12px 24px',
          borderBottom: '1px solid rgba(24, 58, 42, 0.1)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '6px' }}>
            <span style={{ fontWeight: '600', color: 'var(--color-forest-dark)' }}>
              {cartSubtotal >= freeDeliveryThreshold
                ? '🎉 You unlocked FREE Society Delivery!'
                : `Add ₹${freeDeliveryThreshold - cartSubtotal} more for FREE Delivery`}
            </span>
            <span style={{ fontWeight: '700', color: 'var(--color-forest)' }}>
              ₹{cartSubtotal} / ₹{freeDeliveryThreshold}
            </span>
          </div>

          <div style={{ height: '6px', background: 'rgba(24, 58, 42, 0.15)', borderRadius: 'var(--radius-full)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${progressToFreeDelivery}%`, background: 'var(--color-forest)', borderRadius: 'var(--radius-full)', transition: 'width 0.3s ease' }} />
          </div>
        </div>

        {/* Cart Items List */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          {cart.length > 0 ? (
            cart.map(item => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  gap: '14px',
                  padding: '14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface-subtle)',
                  border: '1px solid var(--color-border)',
                  position: 'relative'
                }}
              >
                <img
                  src={assetUrl(item.image)}
                  alt={item.name}
                  style={{ width: '64px', height: '64px', borderRadius: 'var(--radius-sm)', objectFit: 'cover' }}
                />

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <h4 style={{ fontWeight: '700', fontSize: '0.92rem', color: 'var(--color-forest)', lineHeight: '1.2' }}>
                        {item.name}
                      </h4>
                      <button
                        onClick={() => removeFromCart(item.id)}
                        style={{ color: 'var(--color-charcoal-light)', padding: '2px' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                      {item.subtitle}
                    </div>
                  </div>

                  {/* Quantity and Price */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      background: '#FFFFFF',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid var(--color-border)'
                    }}>
                      <button
                        onClick={() => updateCartQty(item.id, -1)}
                        style={{ width: '26px', height: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Minus size={12} />
                      </button>
                      <span style={{ width: '24px', textAlign: 'center', fontSize: '0.8rem', fontWeight: '700' }}>
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateCartQty(item.id, 1)}
                        style={{ width: '26px', height: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                      ₹{item.price * item.qty}
                    </div>
                  </div>
                </div>

              </div>
            ))
          ) : (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--color-charcoal-muted)' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🌱</div>
              <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)' }}>
                Your cart is empty
              </h4>
              <p style={{ fontSize: '0.84rem', marginTop: '6px', marginBottom: '20px' }}>
                Discover hardy indoor plants, balcony seed packs, or try our interactive Garden Builder.
              </p>
              <button
                onClick={() => {
                  setIsCartOpen(false);
                  setActiveTab('builder');
                }}
                className="btn btn-primary btn-sm"
              >
                <Sparkles size={14} color="#D4A373" /> Build My Garden
              </button>
            </div>
          )}
        </div>

        {/* Footer Checkout Bar */}
        {cart.length > 0 && (
          <div style={{
            padding: '20px 24px',
            borderTop: '1px solid var(--color-border)',
            background: 'var(--bg-surface)'
          }}>
            {/* Bill Breakdown */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.82rem', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                <span>Item Subtotal</span>
                <span>₹{cartSubtotal}</span>
              </div>
              {cartDiscount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-success)', fontWeight: '600' }}>
                  <span>Society Resident Discount</span>
                  <span>-₹{cartDiscount}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                <span>Delivery Charge</span>
                <span>{cartDeliveryFee === 0 ? 'FREE' : `₹${cartDeliveryFee}`}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '800', fontSize: '1.15rem', color: 'var(--color-forest)', paddingTop: '8px', borderTop: '1px solid var(--color-border)' }}>
                <span>Total Amount</span>
                <span>₹{cartTotal.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Checkout Action */}
            <button
              onClick={handleCheckoutClick}
              className="btn btn-primary btn-lg"
              style={{ width: '100%', justifyContent: 'center' }}
            >
              Proceed to Delivery <ArrowRight size={16} />
            </button>
          </div>
        )}

      </div>
    </>
  );
}

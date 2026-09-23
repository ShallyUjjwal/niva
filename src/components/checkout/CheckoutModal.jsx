import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import { 
  X, 
  MapPin, 
  Truck, 
  Wrench, 
  CreditCard, 
  ShieldCheck, 
  Sparkles, 
  Check, 
  ArrowRight,
  Smartphone
} from 'lucide-react';

export default function CheckoutModal({ onOrderComplete }) {
  const { 
    isCheckoutModalOpen, 
    setIsCheckoutModalOpen, 
    cart, 
    cartTotal, 
    cartSubtotal, 
    cartDiscount, 
    cartDeliveryFee, 
    currentSociety, 
    currentCity, 
    placeOrder,
    user,
    showToast,
  } = useGarden();

  // Step state (1: Address, 2: Slot & Installation, 3: Payment)
  const [checkoutStep, setCheckoutStep] = useState(1);

  // Form states
  const [flatTower, setFlatTower] = useState('Flat 804, Tower 3');
  const [deliverySlot, setDeliverySlot] = useState('Tomorrow Morning (10 AM – 2 PM)');
  const [includeInstallation, setIncludeInstallation] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('upi'); // 'upi' | 'card' | 'cod' | 'netbanking'
  const [upiId, setUpiId] = useState('user@okhdfcbank');
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState(null);

  // Saved addresses (real backend) — prefill + selection at step 1
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState(null); // null = custom entry
  const [saveThisAddress, setSaveThisAddress] = useState(false);
  const [addressError, setAddressError] = useState(null);

  // Load saved addresses when checkout opens (logged-in customers only).
  useEffect(() => {
    if (!isCheckoutModalOpen || !user) return;
    let cancelled = false;
    api.getAddresses()
      .then(list => {
        if (cancelled) return;
        setSavedAddresses(list);
        const def = list.find(a => a.isDefault) || list[0];
        if (def) {
          setSelectedAddressId(def.id);
          setFlatTower(def.flatTower || '');
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isCheckoutModalOpen, user?.id]);

  if (!isCheckoutModalOpen) return null;
  const finalTotal = cartTotal + (includeInstallation ? 1499 : 0);

  const handleCompletePayment = async (e) => {
    e.preventDefault();
    setPlacing(true);
    setOrderError(null);
    try {
      const order = await placeOrder({
        address: `${flatTower}, ${currentSociety.name}, ${currentCity.name}`,
        deliverySlot,
        includeGardener: includeInstallation,
        paymentMethod,
        deliveryType: 'delivery',
        savedAddressId: selectedAddressId,
      });
      if (order && onOrderComplete) {
        onOrderComplete(order);
      }
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => setIsCheckoutModalOpen(false)}>
      <div 
        className="modal-content modal-content-lg" 
        onClick={(e) => e.stopPropagation()}
        style={{ padding: '0', overflow: 'hidden' }}
      >
        {/* Header */}
        <div style={{
          padding: '20px 28px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-surface)'
        }}>
          <div>
            <span className="badge badge-forest">Safe & Secure Checkout</span>
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: 'var(--color-forest)', marginTop: '4px' }}>
              Finalize Your Urban Garden Order
            </h3>
          </div>
          <button onClick={() => setIsCheckoutModalOpen(false)} style={{ padding: '6px' }}>
            <X size={20} color="var(--color-charcoal-light)" />
          </button>
        </div>

        {/* Step Indicator */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', borderBottom: '1px solid var(--color-border)', background: 'var(--bg-surface-subtle)' }}>
          <div style={{ padding: '12px', textAlign: 'center', fontWeight: '700', fontSize: '0.8rem', color: checkoutStep >= 1 ? 'var(--color-forest)' : 'var(--color-charcoal-light)', borderBottom: checkoutStep === 1 ? '2px solid var(--color-forest)' : 'none' }}>
            1. Society Address
          </div>
          <div style={{ padding: '12px', textAlign: 'center', fontWeight: '700', fontSize: '0.8rem', color: checkoutStep >= 2 ? 'var(--color-forest)' : 'var(--color-charcoal-light)', borderBottom: checkoutStep === 2 ? '2px solid var(--color-forest)' : 'none' }}>
            2. Slot & Installation
          </div>
          <div style={{ padding: '12px', textAlign: 'center', fontWeight: '700', fontSize: '0.8rem', color: checkoutStep >= 3 ? 'var(--color-forest)' : 'var(--color-charcoal-light)', borderBottom: checkoutStep === 3 ? '2px solid var(--color-forest)' : 'none' }}>
            3. UPI / Card Payment
          </div>
        </div>

        {/* Body Container */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1.4fr 1fr',
          minHeight: '440px',
        }} className="checkout-modal-grid">

          {/* Left Form Area */}
          <div style={{ padding: '28px', overflowY: 'auto' }}>
            
            {/* STEP 1: Address */}
            {checkoutStep === 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-forest)' }}>
                  Delivery Location in {currentCity.name}
                </h4>

                <div style={{ background: 'var(--color-forest-pale)', padding: '14px', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                  <MapPin size={18} color="var(--color-forest)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontWeight: '700', fontSize: '0.88rem', color: 'var(--color-forest)' }}>
                      {currentSociety.name}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                      Society Guard Desk Delivery Supported
                    </div>
                  </div>
                </div>

                {/* Saved addresses — click to prefill */}
                {user && savedAddresses.length > 0 && (
                  <div>
                    <label className="form-label">Your saved addresses</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {savedAddresses.map(a => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => { setSelectedAddressId(a.id); setFlatTower(a.flatTower || ''); }}
                          style={{
                            textAlign: 'left', padding: '10px 12px', borderRadius: 'var(--radius-md)',
                            border: selectedAddressId === a.id ? '1.5px solid var(--color-forest)' : '1px solid var(--color-border)',
                            background: selectedAddressId === a.id ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                            cursor: 'pointer', fontSize: '0.82rem',
                          }}
                        >
                          <strong>{a.label || a.flatTower}</strong>
                          <span style={{ color: 'var(--color-charcoal-muted)' }}>
                            {' '}· {a.flatTower}, {a.society || currentSociety.name}, {a.city}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="form-label">Flat / Tower / Apartment Number</label>
                  <input
                    type="text"
                    value={flatTower}
                    onChange={(e) => { setFlatTower(e.target.value); setSelectedAddressId(null); }}
                    placeholder="e.g. Tower 3, Flat 804"
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Recipient Phone for Delivery OTP</label>
                  <input
                    type="tel"
                    defaultValue={user?.phone || '+91 98182 45902'}
                    className="form-input"
                  />
                </div>

                {user && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', color: 'var(--color-charcoal)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={saveThisAddress}
                      onChange={(e) => setSaveThisAddress(e.target.checked)}
                      style={{ accentColor: 'var(--color-forest)', width: 16, height: 16 }}
                    />
                    Save this address for next time
                  </label>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    if (!flatTower.trim()) {
                      setAddressError('Please enter your flat/tower number.');
                      return;
                    }
                    setAddressError(null);
                    if (user && saveThisAddress && !selectedAddressId) {
                      try {
                        const saved = await api.addAddress({
                          label: 'Home',
                          flatTower: flatTower.trim(),
                          society: currentSociety.name,
                          city: currentCity.name,
                          phone: user.phone || null,
                          isDefault: savedAddresses.length === 0,
                        });
                        setSavedAddresses(prev => [saved, ...prev]);
                        setSelectedAddressId(saved.id);
                        setSaveThisAddress(false);
                      } catch (err) {
                        showToast('Could not save address', err.message, 'error');
                      }
                    }
                    setCheckoutStep(2);
                  }}
                  className="btn btn-primary"
                  style={{ marginTop: '12px' }}
                >
                  Proceed to Delivery Slots <ArrowRight size={16} />
                </button>
                {addressError && (
                  <div style={{ background: '#fdecea', color: '#b3261e', padding: '8px 12px', borderRadius: 8, fontSize: '0.82rem' }}>
                    {addressError}
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: Slot & Installation (Spec #27 & #33) */}
            {checkoutStep === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-forest)' }}>
                  Choose Delivery Window
                </h4>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {[
                    { label: 'Tomorrow Morning', time: '10:00 AM – 02:00 PM', badge: 'Fastest' },
                    { label: 'Tomorrow Evening', time: '04:00 PM – 08:00 PM', badge: 'Evening' },
                    { label: 'This Weekend (Saturday)', time: '11:00 AM – 03:00 PM', badge: 'Weekend' },
                  ].map((s, idx) => (
                    <label
                      key={idx}
                      onClick={() => setDeliverySlot(`${s.label} (${s.time})`)}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 'var(--radius-md)',
                        border: `1px solid ${deliverySlot.includes(s.label) ? 'var(--color-forest)' : 'var(--color-border)'}`,
                        background: deliverySlot.includes(s.label) ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'pointer'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: '700', fontSize: '0.86rem', color: 'var(--color-forest)' }}>{s.label}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-muted)' }}>{s.time}</div>
                      </div>
                      <span className="badge badge-forest">{s.badge}</span>
                    </label>
                  ))}
                </div>

                {/* Optional Gardener Installation Toggle */}
                <div style={{
                  background: 'var(--color-terracotta-pale)',
                  border: '1px solid rgba(155, 94, 60, 0.3)',
                  borderRadius: 'var(--radius-md)',
                  padding: '16px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px'
                }}>
                  <input
                    type="checkbox"
                    checked={includeInstallation}
                    onChange={(e) => setIncludeInstallation(e.target.checked)}
                    style={{ accentColor: 'var(--color-terracotta)', width: '18px', height: '18px', marginTop: '2px' }}
                  />
                  <div>
                    <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-terracotta)' }}>
                      Add Urban Company Mali Installation (+₹1,499)
                    </div>
                    <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '2px', lineHeight: '1.4' }}>
                      Certified gardener will arrive with the delivery, unpack all pots, arrange plant heights on stands, and apply organic root booster.
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="button" onClick={() => setCheckoutStep(1)} className="btn btn-secondary">
                    Back
                  </button>
                  <button type="button" onClick={() => setCheckoutStep(3)} className="btn btn-primary" style={{ flex: 1 }}>
                    Proceed to Payment <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: Payment */}
            {checkoutStep === 3 && (
              <form onSubmit={handleCompletePayment} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-forest)' }}>
                  Select Payment Method
                </h4>

                {/* Methods */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {[
                    { id: 'upi', label: 'Instant UPI (Google Pay, PhonePe, Paytm)', icon: '⚡' },
                    { id: 'card', label: 'Credit / Debit Cards (Visa, Mastercard, RuPay)', icon: '💳' },
                    { id: 'netbanking', label: 'Net Banking (HDFC, ICICI, SBI)', icon: '🏦' },
                    { id: 'cod', label: 'Cash on Delivery (COD)', icon: '💵' },
                  ].map(m => (
                    <label
                      key={m.id}
                      onClick={() => setPaymentMethod(m.id)}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 'var(--radius-md)',
                        border: `1px solid ${paymentMethod === m.id ? 'var(--color-forest)' : 'var(--color-border)'}`,
                        background: paymentMethod === m.id ? 'var(--color-forest-pale)' : 'var(--bg-surface-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        cursor: 'pointer',
                        fontSize: '0.86rem',
                        fontWeight: paymentMethod === m.id ? '700' : '500',
                        color: 'var(--color-forest)'
                      }}
                    >
                      <span>{m.icon}</span>
                      <span>{m.label}</span>
                    </label>
                  ))}
                </div>

                {paymentMethod === 'upi' && (
                  <div>
                    <label className="form-label">Your UPI ID / VPA</label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="mobile@upi or id@okhdfcbank"
                      className="form-input"
                      style={{ fontSize: '0.84rem' }}
                    />
                  </div>
                )}

                <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                  <button type="button" onClick={() => setCheckoutStep(2)} className="btn btn-secondary">
                    Back
                  </button>
                  <button type="submit" disabled={placing} className="btn btn-primary btn-lg" style={{ flex: 1, justifyContent: 'center', opacity: placing ? 0.7 : 1 }}>
                    {placing ? 'Placing order…' : `Pay ₹${finalTotal.toLocaleString('en-IN')} & Place Order`}
                  </button>
                </div>
                {orderError && (
                  <div style={{ background: '#fdecea', color: '#b3261e', padding: '10px 12px', borderRadius: 8, fontSize: '0.84rem' }}>
                    {orderError}
                  </div>
                )}
              </form>
            )}

          </div>

          {/* Right Summary Column */}
          <div style={{
            background: 'var(--bg-surface-subtle)',
            padding: '24px',
            borderLeft: '1px solid var(--color-border)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between'
          }}>
            <div>
              <h4 style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '14px' }}>
                Order Summary ({cart.length} items)
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto', marginBottom: '16px' }}>
                {cart.map((item, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
                    <span style={{ color: 'var(--color-charcoal)' }}>{item.qty}x {item.name}</span>
                    <span style={{ fontWeight: '700', color: 'var(--color-forest)' }}>₹{item.price * item.qty}</span>
                  </div>
                ))}
                {includeInstallation && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--color-terracotta)', fontWeight: '700' }}>
                    <span>1x Doorstep Mali Installation</span>
                    <span>₹1,499</span>
                  </div>
                )}
              </div>

              <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.82rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                  <span>Items Subtotal</span>
                  <span>₹{cartSubtotal}</span>
                </div>
                {cartDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-success)' }}>
                    <span>Society Discount</span>
                    <span>-₹{cartDiscount}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                  <span>Direct Tower Delivery</span>
                  <span>{cartDeliveryFee === 0 ? 'FREE' : `₹${cartDeliveryFee}`}</span>
                </div>
              </div>
            </div>

            <div style={{ borderTop: '2px solid var(--color-border)', paddingTop: '14px', marginTop: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontWeight: '700', color: 'var(--color-forest)' }}>Total Payable</span>
                <span style={{ fontSize: '1.5rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                  ₹{finalTotal.toLocaleString('en-IN')}
                </span>
              </div>
              <span style={{ fontSize: '0.7rem', color: 'var(--color-charcoal-light)' }}>
                Inclusive of GST & Transit insurance
              </span>
            </div>

          </div>

        </div>

      </div>

      <style>{`
        @media (max-width: 768px) {
          .checkout-modal-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

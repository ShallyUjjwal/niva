import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { getAllServices } from '../../lib/vendorServicesApi';
import { ChevronDown, X } from 'lucide-react';
import { openConsentPreferences } from '../../lib/consent';

// =============================================================================
// NIVA marketplace footer.
//
// Information architecture (6 sections) mirrors a large e-commerce footer:
// brand / shop / grow / services / community / help. Every item is a
// REAL navigational link — a hash deep link the router understands, an in-app
// action (drawer / modal / preset), or an inline info panel that hands over a
// real contact route. No dead links, no fabricated pages, no floating
// notifications over the page.
//
// On ≤900px viewports the columns become accordions (<details>/<summary>),
// which keeps keyboard + screen-reader semantics for free.
// =============================================================================

// Cross-component presets: the footer writes these sessionStorage keys just
// before switching tabs; the destination view consumes + clears them on mount.
const SHOP_SORT_KEY = 'niva.shop.sort';
const SERVICE_PRESET_KEY = 'niva.service.preset';

const COLUMNS = [
  {
    id: 'shop',
    title: 'Shop',
    links: [
      { label: 'Plants', tab: 'shop', catalog: 'plants' },
      { label: 'Seeds', tab: 'shop', catalog: 'seeds' },
      { label: 'Pots & Supplies', tab: 'shop', catalog: 'pots' },
    ],
  },
  {
    id: 'grow',
    title: 'Grow',
    links: [
      { label: 'Build My Garden', tab: 'builder' },
      { label: 'My Garden', tab: 'my-garden' },
      { label: 'Plant Care', tab: 'services', service: 'plant_care_visit' },
      { label: 'Plant Doctor', tab: 'community' },
    ],
  },
  {
    id: 'services',
    title: 'Services',
    links: [
      { label: 'Gardener', tab: 'services', service: 'plant_care_visit' },
      { label: 'Garden Setup', tab: 'services', service: 'balcony_setup' },
      { label: 'Maintenance', tab: 'services', service: 'pruning_grooming' },
    ],
  },
  {
    id: 'community',
    title: 'Community',
    links: [
      { label: 'NIVA Community', tab: 'community' },
      { label: 'Become a Vendor', hash: '#/vendor/register' },
    ],
  },
  {
    id: 'help',
    title: 'Help',
    links: [
      { label: 'Track Order', tab: 'orders' },
      { label: 'Shipping & Returns', action: 'shipping' },
      { label: 'FAQs', action: 'faqs' },
      { label: 'Contact', action: 'support' },
    ],
  },
];

function FooterLink({ link, onGo }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onGo(link)}
        className="footer-link"
      >
        {link.label}
      </button>
    </li>
  );
}

export default function Footer() {
  const {
    activeTab, setActiveTab, setShopCatalog, setSearchQuery, setIsWishlistOpen,
    setActiveServiceForBooking, setIsBookingModalOpen,
  } = useGarden();

  // Newsletter — one honest, local acknowledgement. There is no backend
  // subscriber list yet, so the footer makes NO claims about member counts.
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  // Policy/about copy rendered INLINE in the footer (not as a toast).
  const [info, setInfo] = useState(null);

  const INFO_PANELS = {
    about: {
      title: 'About NIVA',
      body: 'NIVA is the modern Indian lifestyle platform for plants, garden products, services, inspiration and community — connecting customers, vendors and malis.',
    },
    careers: {
      title: 'Careers at NIVA',
      body: 'We’d love to meet you — write to careers@niva.in with your role and portfolio.',
    },
    support: {
      title: 'We’re here to help',
      body: 'Reach NIVA support at support@niva.in — replies within one working day.',
    },
    'vendor-guidelines': {
      title: 'Vendor Guidelines',
      body: 'Vendors are verified by the NIVA team before listings go live. Start your application via Become a NIVA Vendor, and our onboarding team will walk you through the guidelines.',
    },
    shipping: {
      title: 'Shipping & Delivery',
      body: 'Plants ship potted in organic soil with a 14-day transit guarantee across Noida, Delhi NCR, Bengaluru & Mumbai.',
    },
    returns: {
      title: 'Returns & Refunds',
      body: 'If an eligible plant arrives damaged or dies within 14 days, we replace it free. Start a claim from Track Order or support@niva.in.',
    },
    cancellation: {
      title: 'Cancellation Policy',
      body: 'Orders can be cancelled before dispatch; service bookings up to 12 hours before the slot. Write to support@niva.in for help.',
    },
    faqs: {
      title: 'FAQs',
      body: 'Common questions on delivery, plant care and vendor verification are answered by our team at support@niva.in.',
    },
  };

  const go = (link) => {
    if (link.action === 'wishlist') { setIsWishlistOpen(true); return; }
    if (link.action) { setInfo(INFO_PANELS[link.action] || null); requestAnimationFrame(() => window.scrollTo(0, 0)); return; }
    if (link.hash) { window.location.hash = link.hash; requestAnimationFrame(() => window.scrollTo(0, 0)); return; }
    if (link.sort) {
      // ShopView reads + clears this on mount (fresh mount happens on tab switch).
      try { window.sessionStorage.setItem(SHOP_SORT_KEY, link.sort); } catch { /* private mode */ }
    }
    if (link.search !== undefined) setSearchQuery(link.search);
    else if (link.service || link.catalog) setSearchQuery('');
    if (link.catalog) setShopCatalog(link.catalog);
    if (link.service) {
      // Already on the services page? ServicesView only consumes the
      // sessionStorage preset on mount, so a same-page footer click would
      // otherwise die silently and leave a stale preset behind. Open the
      // booking flow directly instead — resolving the live catalog row so
      // the modal books a real, priced service.
      if (activeTab === 'services') {
        try { window.sessionStorage.removeItem(SERVICE_PRESET_KEY); } catch { /* private mode */ }
        getAllServices().then((rows) => {
          const svc = rows.find((s) => s.serviceKey === link.service);
          if (svc) {
            setActiveServiceForBooking(svc);
            setIsBookingModalOpen(true);
          }
        }).catch(() => { /* catalog unreachable; ServicesView shows its empty state */ });
        return;
      }
      try { window.sessionStorage.setItem(SERVICE_PRESET_KEY, link.service); } catch { /* private mode */ }
    }
    if (link.tab) setActiveTab(link.tab);
    requestAnimationFrame(() => window.scrollTo(0, 0));
  };

  const joinNewsletter = (e) => {
    e.preventDefault();
    if (!email.trim() || subscribed) return;
    setSubscribed(true);
    setEmail('');
    // The submit button itself switches to "Welcome aboard" — inline feedback.
  };

  return (
    <footer className="site-footer" style={{
      background: 'var(--color-forest-dark)',
      color: '#E4ECE7',
      paddingTop: '56px',
      paddingBottom: '32px',
      marginTop: '60px',
      borderTop: '1px solid rgba(255, 255, 255, 0.08)',
    }}>
      <div className="container">

        {/* Brand Promise Marquee */}
        <PromiseMarquee />

        {/* Marketplace columns — accordion sections on mobile */}
        <nav aria-label="Footer" className="footer-cols">
          {COLUMNS.map((col) => (
            <details key={col.id} className="footer-col" open>
              <summary>
                <span className="footer-col-title">{col.title}</span>
                <ChevronDown size={16} className="footer-col-chevron" color="#A9B89F" aria-hidden="true" />
              </summary>
              <ul>
                {col.links.map((link) => (
                  <FooterLink key={link.label} link={link} onGo={go} />
                ))}
              </ul>
            </details>
          ))}
        </nav>

        {info && (
          <div
            role="status"
            style={{
              marginBottom: '24px',
              padding: '16px 18px',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '14px',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: '#FFF', marginBottom: '4px' }}>{info.title}</div>
              <div style={{ fontSize: '0.84rem', color: '#A9B89F', lineHeight: 1.55 }}>{info.body}</div>
            </div>
            <button
              type="button"
              onClick={() => setInfo(null)}
              aria-label="Close"
              style={{ background: 'none', border: 'none', color: '#A9B89F', cursor: 'pointer', padding: '2px', flexShrink: 0 }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Newsletter — visually prominent band */}
        <div className="footer-newsletter">
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <h5 style={{
              color: '#FFF', fontSize: '1rem', fontWeight: 700,
              letterSpacing: '0.04em', margin: 0,
            }}>
              The Urban Grower Dispatch
            </h5>
            <p style={{ fontSize: '0.86rem', color: '#9EAEA2', margin: '6px 0 0', lineHeight: 1.55 }}>
              Plant care, seasonal tips & garden inspiration.
            </p>
          </div>
          {/* minWidth:0 is load-bearing: without it the form's automatic
              minimum size (min-width:auto on a flex item) is its min-content
              width (~320px), so it could never shrink into the card's content
              box on a phone and pushed the whole page into horizontal scroll.
              flexWrap lets the button drop below the input on narrow screens
              instead of squeezing it to nothing. */}
          <form onSubmit={joinNewsletter} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', flex: '1 1 340px', minWidth: 0, maxWidth: 480 }}>
            <label htmlFor="footer-newsletter-email" style={{ position: 'absolute', left: -9999, width: 1, height: 1, overflow: 'hidden' }}>
              Email address for the NIVA newsletter
            </label>
            <input
              id="footer-newsletter-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              autoComplete="email"
              style={{
                flex: '1 1 150px',
                padding: '12px 16px',
                borderRadius: 'var(--radius-md)',
                background: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.18)',
                color: '#FFF',
                fontSize: '0.88rem',
                outline: 'none',
                minWidth: 0,
              }}
            />
            <button
              type="submit"
              className="btn btn-sage"
              disabled={subscribed}
              style={{ padding: '0 22px', borderRadius: 'var(--radius-md)', fontWeight: 700, whiteSpace: 'nowrap', opacity: subscribed ? 0.85 : 1 }}
            >
              {subscribed ? 'Welcome aboard 🌱' : 'Subscribe'}
            </button>
          </form>
        </div>

        {/* Bottom bar */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          paddingTop: '24px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          fontSize: '0.78rem',
          color: '#7D8F83',
        }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px', alignItems: 'center' }}>
            <span>© 2026 NIVA Living Technologies Pvt. Ltd.</span>
            {[
              { label: 'Privacy Policy', hash: '#/privacy' },
              { label: 'Cookie Policy', hash: '#/cookies' },
              // Reopens the consent panel so the saved choice can be changed
              // at any time (requirement of the consent flow).
              { label: 'Cookie preferences', consent: true },
              { label: 'Terms', action: 'support' },
              { label: 'Shipping & Refunds', action: 'support' },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                className="footer-policy-link"
                onClick={() => (p.consent ? openConsentPreferences() : go(p))}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <style>{`
        /* The mobile bottom bar is fixed at 66px tall; without extra space the
           copyright + policy links end up underneath it at the end of the page. */
        @media (max-width: 768px) {
          .site-footer { padding-bottom: 104px !important; }
        }
        .footer-cols {
          display: grid;
          grid-template-columns: 1fr 1.1fr 1fr 1fr 1fr;
          gap: 32px;
          padding: 30px 0 40px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
          margin-bottom: 36px;
        }
        .footer-col ul {
          list-style: none; margin: 14px 0 0; padding: 0;
          display: flex; flex-direction: column; gap: 9px;
        }
        .footer-col-title {
          color: #FFF; font-size: 0.88rem; font-weight: 700; letter-spacing: 0.06em;
        }
        .footer-col summary {
          cursor: pointer; list-style: none; display: flex; align-items: center;
          justify-content: space-between; gap: 8px; user-select: none;
        }
        .footer-col summary::-webkit-details-marker { display: none; }
        .footer-col summary:focus-visible,
        .footer-link:focus-visible,
        .footer-policy-link:focus-visible {
          outline: 2px solid #A9B89F; outline-offset: 3px; border-radius: 4px;
        }
        .footer-link {
          background: none; border: none; padding: 0; cursor: pointer;
          color: #A9B89F; textAlign: left; font-size: 0.85rem; line-height: 1.5;
          transition: color 0.15s ease;
        }
        .footer-link:hover { color: #FFF; }
        .footer-policy-link {
          background: none; border: none; padding: 0; cursor: pointer;
          color: #7D8F83; font-size: 0.78rem; transition: color 0.15s ease;
        }
        .footer-policy-link:hover { color: #FFF; }
        .footer-newsletter {
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: var(--radius-xl);
          padding: 28px 32px;
          margin-bottom: 40px;
          display: flex; flex-wrap: wrap; align-items: center;
          gap: 24px; justify-content: space-between;
        }
        .footer-col-chevron { transition: transform 0.2s ease; }
        .footer-col[open] .footer-col-chevron { transform: rotate(180deg); }

        /* Brand promise marquee — one row, continuous right→left, seamless loop.
           Spacing lives on the items (not a container gap) so the 50% translate
           of the duplicated track lines up exactly at the loop seam. */
        .promise-marquee {
          overflow: hidden;
          padding: 10px 0 40px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
          margin-bottom: 4px;
          -webkit-mask-image: linear-gradient(90deg, transparent, #000 48px, #000 calc(100% - 48px), transparent);
          mask-image: linear-gradient(90deg, transparent, #000 48px, #000 calc(100% - 48px), transparent);
        }
        .promise-track {
          display: flex;
          width: max-content;
          animation: promise-scroll 34s linear infinite;
        }
        .promise-marquee:hover .promise-track { animation-play-state: paused; }
        .promise-group { display: flex; }
        .promise-item {
          flex-shrink: 0;
          white-space: nowrap;
          padding-right: 4.5rem;
        }
        .promise-item-title {
          display: flex;
          align-items: center;
          gap: 9px;
          font-size: 0.92rem;
          font-weight: 700;
          letter-spacing: 0.02em;
          color: #FFF;
          line-height: 1.35;
        }
        .promise-item-emoji {
          font-size: 1.02rem;
          line-height: 1;
        }
        .promise-item-text {
          font-size: 0.78rem;
          color: #9EAEA2;
          line-height: 1.35;
          margin-top: 3px;
        }
        @keyframes promise-scroll {
          from { transform: translate3d(0, 0, 0); }
          to { transform: translate3d(-50%, 0, 0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .promise-marquee { overflow-x: auto; }
          .promise-track { animation: none; }
        }
        @media (max-width: 640px) {
          .promise-item { padding-right: 3rem; }
          .promise-marquee { padding-bottom: 30px; }
        }
        @media (min-width: 901px) {
          /* Desktop: summaries are static headings, columns always open */
          .footer-col summary { pointer-events: none; }
          .footer-col-chevron { display: none; }
        }
        @media (max-width: 900px) {
          .footer-cols { grid-template-columns: 1fr; gap: 0; padding: 20px 0 8px; }
          .footer-col { border-bottom: 1px solid rgba(255,255,255,0.08); }
          .footer-col:last-child { border-bottom: none; }
          .footer-col summary { padding: 14px 0; }
          .footer-col ul { margin: 0 0 14px; }
        }
      `}</style>
    </footer>
  );
}

// Brand promise marquee — five compact two-line items (emoji + bold title,
// short supporting line) scrolling right→left in one seamless loop.
const PROMISES = [
  { emoji: '🌱', title: 'Ready-to-Grow Plants', text: 'Potted in quality soil and delivered ready for your space.' },
  { emoji: '🛡️', title: '14-Day Plant Guarantee', text: 'If your eligible plant doesn\'t make it, we\'ll help make it right.' },
  { emoji: '🧑‍🌾', title: 'NIVA Care', text: 'Monthly gardener visits, seasonal care and plant health support.' },
  { emoji: '🏡', title: 'Society Green Clubs', text: 'Connect with plant parents and grow together in your community.' },
  { emoji: '🎨', title: 'Garden Makeovers', text: 'Transform your balcony, terrace or indoor space with NIVA experts.' },
];

function PromiseMarquee() {
  return (
    <div className="promise-marquee">
      <div className="promise-track">
        {[0, 1].map((copy) => (
          <div className="promise-group" key={copy} aria-hidden={copy === 1}>
            {PROMISES.map(({ emoji, title, text }) => (
              <div className="promise-item" key={title}>
                <div className="promise-item-title">
                  <span className="promise-item-emoji" aria-hidden="true">{emoji}</span>
                  {title}
                </div>
                <div className="promise-item-text">{text}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

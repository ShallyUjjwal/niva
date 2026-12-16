import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { GardenProvider, useGarden } from './context/GardenContext';
import AuthModal from './components/auth/AuthModal';
import ProfileModal from './components/auth/ProfileModal';
import AdminShell from './components/admin/AdminShell';
import AdminLoginPage from './components/admin/AdminLoginPage';

// Common Components
import Navbar from './components/common/Navbar';
import MobileNav from './components/common/MobileNav';
import Footer from './components/common/Footer';
import Notification from './components/common/Notification';
import LocationModal from './components/common/LocationModal';
import ConsentBanner from './components/common/ConsentBanner';
import AssistantChat from './components/assistant/AssistantChat';

// Legal pages — static, verified copy only (Privacy Policy / Cookie Policy).
import PrivacyPolicy from './components/legal/PrivacyPolicy';
import CookiePolicy from './components/legal/CookiePolicy';

// Home Components
import HeroSection from './components/home/HeroSection';
import QuickDiscovery from './components/home/QuickDiscovery';
import BuildGardenCTA from './components/home/BuildGardenCTA';
import TrendingSection from './components/home/TrendingSection';
import InspoTeaser from './components/home/InspoTeaser';
import ServicesTeaser from './components/home/ServicesTeaser';
import SocietyTeaser from './components/home/SocietyTeaser';

// Main Views — heavy tab-level views are code-split (loaded on first visit);
// always-mounted modals stay eager so opening them never shows a fallback.
const GardenBuilder = lazy(() => import('./components/gardenBuilder/GardenBuilder'));
const ShopView = lazy(() => import('./components/shop/ShopView'));
const MyOrdersView = lazy(() => import('./components/auth/MyOrdersView'));
const MyGardenDashboard = lazy(() => import('./components/myGarden/MyGardenDashboard'));
const CommunityView = lazy(() => import('./components/community/CommunityView'));
const ServicesView = lazy(() => import('./components/services/ServicesView'));
const ExploreView = lazy(() => import('./components/explore/ExploreView'));
const VendorsListView = lazy(() => import('./components/vendors/VendorsListView'));
const VendorStorefront = lazy(() => import('./components/vendors/VendorStorefront'));
const PlantDetailPage = lazy(() => import('./components/shop/PlantDetailPage'));
const VendorPortal = lazy(() => import('./components/vendor-portal/VendorPortal'));
const AdminView = lazy(() => import('./components/admin/AdminView'));

import ProductDetailModal from './components/shop/ProductDetailModal';
import InspoDetailModal from './components/inspo/InspoDetailModal';

// Checkout & Services Modals
import CartDrawer from './components/checkout/CartDrawer';
import WishlistDrawer from './components/wishlist/WishlistDrawer';
import CheckoutModal from './components/checkout/CheckoutModal';
import OrderSuccessModal from './components/checkout/OrderSuccessModal';
import BookingModal from './components/services/BookingModal';

// Reorganized routing (hash ↔ activeTab sync)
import {
  installRouter, navigateToHash, vendorSlugFromHash, plantIdFromHash,
} from './lib/router';
import { VENDOR_PAGES, adminPageHash } from './routes';

function ViewLoading() {
  return (
    <div
      className="view-loading"
      style={{ display: 'grid', placeItems: 'center', minHeight: '40vh', color: '#5a6b5d' }}
    >
      Loading…
    </div>
  );
}

function CustomerViews({ detail }) {
  const { activeTab, activePlantId } = useGarden();

  switch (activeTab) {
    case 'home':
      return (
        <>
          <HeroSection />
          <QuickDiscovery />
          <BuildGardenCTA />
          <TrendingSection />
          <InspoTeaser />
          <ServicesTeaser />
          <SocietyTeaser />
        </>
      );
    case 'shop': return <ShopView />;
    // Seeds & Pots live inside the unified Shop page (catalog selector);
    // the standalone Seeds page is retired — 'seeds' now opens Shop on Seeds.
    case 'seeds': return <ShopView />;
    // Inspiration is folded into Community (one unified destination) —
    // #/inspo is kept as a legacy alias so old links/bookmarks still work.
    case 'inspo': return <CommunityView />;
    case 'builder': return <GardenBuilder />;
    case 'community': return <CommunityView />;
    case 'services': return <ServicesView />;
    case 'my-garden': return <MyGardenDashboard />;
    case 'explore': return <ExploreView />;
    // My Orders also owns the two tracking pages (#/orders/<id> and
    // #/bookings/<id>) — same tab, detail view rendered from the URL.
    case 'orders': return <MyOrdersView detail={detail} />;
    case 'vendors': return <VendorsListView />;
    case 'vendor-store': return <VendorStorefront />;
    case 'plant-detail': return <PlantDetailPage plantId={activePlantId} />;
    // Policy pages (#/privacy, #/cookies) — reachable from the footer.
    case 'privacy': return <PrivacyPolicy />;
    case 'cookies': return <CookiePolicy />;
    // Cart & checkout live in the slide-in drawer / modal, not tabs. Deep links
    // to #/cart and #/checkout still must render something real (no blank
    // page): show the shop grid underneath and auto-open the drawer/modal.
    case 'cart': return <ShopView />;
    case 'checkout': return <ShopView />;
    default: return null;
  }
}

// Admin portal: hash sub-page + role guard + sidebar shell.
// #/admin/<page> → AdminView section; unauthenticated admins get the login prompt.
function AdminPortal({ onNavigate }) {
  const [page, setPage] = useState(() => {
    const m = (window.location.hash || '').match(/^#\/admin\/([^/]+)/);
    return m ? m[1] : 'overview';
  });
  useEffect(() => {
    const on = () => {
      const m = (window.location.hash || '').match(/^#\/admin\/([^/]+)/);
      setPage(m ? m[1] : 'overview');
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // Dedicated admin door: #/admin/login renders the standalone login page
  // (no sidebar, no customer navbar) instead of a console section.
  if (page === 'login') return <AdminLoginPage />;

  return (
    <AdminShell page={page} onNavigate={onNavigate}>
      <Suspense fallback={<ViewLoading />}>
        <AdminView section={page} />
      </Suspense>
    </AdminShell>
  );
}

function MainApp() {
  const { activeTab, setActiveTab, setSelectedVendorId, setActivePlantId, showToast, setAuthModalMode, setIsAuthModalOpen, setIsCartOpen, setIsCheckoutModalOpen, requestCheckout, shopCatalog } = useGarden();
  const [completedOrder, setCompletedOrder] = useState(null);
  // Tracking detail ids parsed from the URL by the router (see lib/router.js).
  const [routeDetail, setRouteDetail] = useState({ orderId: null, bookingId: null });
  const settersRef = useRef(null);
  settersRef.current = { setActiveTab, setSelectedVendorId, setActivePlantId, showToast, setAuthModalMode, setIsAuthModalOpen, setIsCartOpen, setIsCheckoutModalOpen, requestCheckout };

  // URL ↔ state sync. The URL wins on load / back / forward / manual edit;
  // state changes write back through existing setActiveTab(...) calls.
  useEffect(() => {
    const uninstall = installRouter((r) => {
      const s = settersRef.current;

      // Tracking deep links (#/orders/<id>, #/bookings/<id>) — set before the
      // tab switch so My Orders renders the detail view, not the list first.
      const orderId = r.orderId || null;
      const bookingId = r.bookingId || null;
      setRouteDetail((prev) => (
        prev.orderId === orderId && prev.bookingId === bookingId ? prev : { orderId, bookingId }
      ));

      // The post-order confirmation belongs to the order that was just placed,
      // not to wherever the visitor navigates next. Leaving it mounted stacked
      // it under any dialog opened on the next page; any route change closes
      // it. (Placing an order does not change the hash, so it stays put there.)
      setCompletedOrder(null);

      // /login and /signup deep links: open the shared AuthModal in that mode.
      // Any other route CLOSES it — #/login → #/plants used to leave the login
      // dialog pinned over the Shop page (and reachable only by its X).
      if (r.authModal) {
        s.setAuthModalMode(r.authModal);
        s.setIsAuthModalOpen(true);
      } else {
        s.setIsAuthModalOpen(false);
      }

      // #/cart and #/checkout deep links: cart & checkout are the slide-in
      // drawer / modal (not tabs), so open them on arrival instead of leaving
      // a blank view. Rendering falls back to the shop grid (see renderTab).
      if (r.tab === 'cart' || r.tab === 'checkout') {
        s.setActiveTab('shop');
        // Checkout may re-open the auth modal below (guest gate), so this
        // branch is exempt from the close in the auth block above.
        if (r.tab === 'cart') s.setIsCartOpen(true);
        // Checkout is auth-gated: requestCheckout() routes guests to the
        // login modal and resumes checkout after a successful sign-in.
        if (r.tab === 'checkout') s.requestCheckout();
        return;
      }

      // No explicit route in the URL (bare / reload) → resume the session's
      // last view instead of snapping home. Fresh visitors have no stored
      // tab, so they still land on home.
      if (!window.location.hash || window.location.hash === '#') {
        let stored = null;
        try { stored = window.sessionStorage.getItem('niva.tab'); } catch { /* ignore */ }
        if (stored && stored !== 'home') {
          s.setActiveTab(stored);
          return;
        }
      }

      // vendor-store is handled below with slug-first ordering (deep-link fix).
      if (r.tab && r.tab !== 'vendor-store') s.setActiveTab(r.tab);
      if (r.tab === 'vendor-store') {
        // Save the slug BEFORE switching tabs: setActiveTab('vendor-store')
        // rebuilds the canonical hash from the stored vendor. If the tab
        // switches first, the stale stored vendor's hash overwrites the
        // deep-linked URL (#/vendors/<requested>) and the storefront opens
        // the wrong vendor (or blanks on first-ever visit when nothing is
        // stored and the hash falls back to the generic #/vendor-store).
        const slug = vendorSlugFromHash() || r.param;
        if (slug) {
          s.setSelectedVendorId(slug);
          s.setActiveTab('vendor-store');
        }
      }
      if (r.tab === 'vendor-portal' && r.vendorPage && !VENDOR_PAGES.has(r.vendorPage)) {
        s.showToast('Page not found', `Unknown vendor page: ${r.vendorPage}`, 'error');
      }
      if (r.plantId) {
        // Plant deep link: show the full-screen detail page. The modal path
        // remains for quick views opened from the shop grid.
        s.setActiveTab('plant-detail');
        s.setActivePlantId(r.plantId);
      }
    });
    return uninstall;
  }, []);

  // Scroll reset on route change. Every navigation — navbar, footer, search,
  // deep links, back/forward, vendor/admin sub-page switches — funnels through
  // activeTab (the render switch) and/or the hash, so watch both: activeTab
  // catches state-driven navigation, a hashchange listener catches hash-only
  // changes where the tab stays the same (#/vendor/orders → #/vendor/products,
  // #/vendors/<a> → #/vendors/<b>). shopCatalog is also part of the route key:
  // Shop→Plants/Seeds/Pots are the SAME tab and the SAME hash (#/plants), so
  // without it a catalog switch inherits the old scroll position and opens the
  // grid mid-page instead of at the top. The first run is skipped so a page
  // reload keeps the browser's restored scroll position. 'instant' overrides
  // the global `html { scroll-behavior: smooth }` so the new page starts at
  // the top immediately instead of animating up from the old scroll offset.
  const [routeHash, setRouteHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => setRouteHash(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // Take ownership of scroll restoration: without this, the browser races the
  // reset below on back/forward and can drop the user mid-page. In-app anchors
  // are unaffected — in this hash-router app every #/… is a route, not an anchor.
  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }, []);
  const prevRouteRef = useRef(null);
  useEffect(() => {
    const route = `${activeTab}|${routeHash}|${shopCatalog}`;
    if (prevRouteRef.current === null) {
      prevRouteRef.current = route;
      return;
    }
    if (prevRouteRef.current === route) return;
    prevRouteRef.current = route;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [activeTab, routeHash, shopCatalog]);

  // Vendor slug changes initiated from inside the storefront view get mirrored
  // into the URL so refresh/share/deep-link always restores the same vendor.
  useEffect(() => {
    if (activeTab === 'vendor-store') {
      const slug = vendorSlugFromHash();
      if (slug) setSelectedVendorId(slug);
    }
  }, [activeTab, setSelectedVendorId]);

  const isAdmin = activeTab === 'admin';

  return (
    <div className="app-wrapper">
      {!isAdmin && <Navbar />}

      <main className="main-content">
        {activeTab === 'vendor-portal' && (
          <Suspense fallback={<ViewLoading />}><VendorPortal /></Suspense>
        )}
        {activeTab !== 'vendor-portal' && activeTab !== 'admin' && (
          <Suspense fallback={<ViewLoading />}><CustomerViews detail={routeDetail} /></Suspense>
        )}
        {isAdmin && (
          <AdminPortal onNavigate={(id) => navigateToHash(adminPageHash(id))} />
        )}
      </main>

      {/* Global Modals & Drawers (shared across customer + vendor portal) */}
      <AuthModal />
      <ProfileModal />
      {activeTab !== 'vendor-portal' && <ProductDetailModal />}
      <InspoDetailModal />
      <LocationModal />
      <CartDrawer />
      <WishlistDrawer />
      {activeTab !== 'vendor-portal' && (
        <CheckoutModal onOrderComplete={(order) => setCompletedOrder(order)} />
      )}
      {completedOrder && (
        <OrderSuccessModal
          order={completedOrder}
          onClose={() => setCompletedOrder(null)}
          onPaymentUpdate={(update) => setCompletedOrder((current) => current ? { ...current, ...update } : current)}
        />
      )}
      {activeTab !== 'vendor-portal' && <BookingModal />}
      <Notification />
      <ConsentBanner />
      {!isAdmin && activeTab !== 'vendor-portal' && <AssistantChat />}

      {!isAdmin && <MobileNav />}
      {!isAdmin && <Footer />}
    </div>
  );
}

export default function App() {
  return (
    <GardenProvider>
      <MainApp />
    </GardenProvider>
  );
}

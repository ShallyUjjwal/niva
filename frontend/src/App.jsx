import React, { useState, useEffect, useRef } from 'react';
import { GardenProvider, useGarden } from './context/GardenContext';
import AuthModal from './components/auth/AuthModal';
import ProfileModal from './components/auth/ProfileModal';
import MyOrdersView from './components/auth/MyOrdersView';
import AdminView from './components/admin/AdminView';
import AdminShell from './components/admin/AdminShell';
import AdminLoginPage from './components/admin/AdminLoginPage';

// Common Components
import Navbar from './components/common/Navbar';
import MobileNav from './components/common/MobileNav';
import Footer from './components/common/Footer';
import Notification from './components/common/Notification';
import LocationModal from './components/common/LocationModal';
import VendorPortal from './components/vendor-portal/VendorPortal';

// Home Components
import HeroSection from './components/home/HeroSection';
import QuickDiscovery from './components/home/QuickDiscovery';
import BuildGardenCTA from './components/home/BuildGardenCTA';
import TrendingSection from './components/home/TrendingSection';
import InspoTeaser from './components/home/InspoTeaser';
import ServicesTeaser from './components/home/ServicesTeaser';
import SocietyTeaser from './components/home/SocietyTeaser';

// Main Views
import GardenBuilder from './components/gardenBuilder/GardenBuilder';
import ShopView from './components/shop/ShopView';
import ProductDetailModal from './components/shop/ProductDetailModal';
import InspoDetailModal from './components/inspo/InspoDetailModal';
import MyGardenDashboard from './components/myGarden/MyGardenDashboard';
import CommunityView from './components/community/CommunityView';
import ServicesView from './components/services/ServicesView';
import ExploreView from './components/explore/ExploreView';
import VendorsListView from './components/vendors/VendorsListView';
import VendorStorefront from './components/vendors/VendorStorefront';
import PlantDetailPage from './components/shop/PlantDetailPage';

// Checkout & Services Modals
import CartDrawer from './components/checkout/CartDrawer';
import WishlistDrawer from './components/wishlist/WishlistDrawer';
import CheckoutModal from './components/checkout/CheckoutModal';
import OrderSuccessModal from './components/checkout/OrderSuccessModal';
import BookingModal from './components/services/BookingModal';
import GardenerTracker from './components/services/GardenerTracker';

// Reorganized routing (hash ↔ activeTab sync)
import {
  installRouter, navigateToHash, vendorSlugFromHash, plantIdFromHash,
} from './lib/router';
import { VENDOR_PAGES, adminPageHash } from './routes';

function CustomerViews() {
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
    case 'orders': return <MyOrdersView />;
    case 'vendors': return <VendorsListView />;
    case 'vendor-store': return <VendorStorefront />;
    case 'plant-detail': return <PlantDetailPage plantId={activePlantId} />;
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
      <AdminView section={page} />
    </AdminShell>
  );
}

function MainApp() {
  const { activeTab, setActiveTab, setSelectedVendorId, setActivePlantId, showToast, setAuthModalMode, setIsAuthModalOpen, setIsCartOpen, setIsCheckoutModalOpen } = useGarden();
  const [completedOrder, setCompletedOrder] = useState(null);
  const settersRef = useRef(null);
  settersRef.current = { setActiveTab, setSelectedVendorId, setActivePlantId, showToast, setAuthModalMode, setIsAuthModalOpen, setIsCartOpen, setIsCheckoutModalOpen };

  // URL ↔ state sync. The URL wins on load / back / forward / manual edit;
  // state changes write back through existing setActiveTab(...) calls.
  useEffect(() => {
    const uninstall = installRouter((r) => {
      const s = settersRef.current;

      // /login and /signup deep links: open the shared AuthModal in that mode.
      if (r.authModal) {
        s.setAuthModalMode(r.authModal);
        s.setIsAuthModalOpen(true);
      }

      // #/cart and #/checkout deep links: cart & checkout are the slide-in
      // drawer / modal (not tabs), so open them on arrival instead of leaving
      // a blank view. Rendering falls back to the shop grid (see renderTab).
      if (r.tab === 'cart' || r.tab === 'checkout') {
        s.setActiveTab('shop');
        if (r.tab === 'cart') s.setIsCartOpen(true);
        if (r.tab === 'checkout') s.setIsCheckoutModalOpen(true);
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
        {activeTab === 'vendor-portal' && <VendorPortal />}
        {activeTab !== 'vendor-portal' && activeTab !== 'admin' && <CustomerViews />}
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
        />
      )}
      {activeTab !== 'vendor-portal' && <BookingModal />}
      <GardenerTracker />
      <Notification />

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

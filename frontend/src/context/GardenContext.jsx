import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { TAB_TO_HASH, routerIsApplying } from '../lib/router';
import { 
  SUBSCRIPTIONS_DATA, 
  USER_INITIAL_GARDEN, 
  GAMIFICATION_BADGES
} from '../data/mockData';
import { 
  SOCIETIES_MOCK, 
  CITIES_MOCK 
} from '../data/categories';
import confetti from 'canvas-confetti';
import * as api from '../lib/api';
// Cookie/storage consent — `niva.location` is OPTIONAL (Preferences) storage,
// so it may only be read or written after the visitor allows it (see
// lib/consent.js). Everything shopping-related (guest cart/wishlist) stays
// strictly necessary and is deliberately NOT gated.
import { hasConsent, useConsent } from '../lib/consent';

const GardenContext = createContext();

// Real plant rows (from the backend) have UUID ids; legacy mock items
// (seeds, pots, services) use string ids. Only UUID plant items sync to
// the server cart/orders.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRealPlantId = (id) => typeof id === 'string' && UUID_RE.test(id);

const ORDER_STATUS_TO_STEP = {
  pending: 1, accepted: 2, preparing: 2, ready: 3,
  out_for_delivery: 3, completed: 4, cancelled: 0, declined: 0,
};

export function GardenProvider({ children }) {
  // Navigation & View States — active tab + open vendor survive a page
  // refresh so the storefront URL/state can be restored (sessionStorage).
  const [activeTab, setActiveTabState] = useState(() => {
    try { return window.sessionStorage.getItem('niva.tab') || 'home'; } catch { return 'home'; }
  });

  // URL sync: every navigation also writes the canonical hash so deep links,
  // refresh restore and browser back/forward work (see ROUTE_MAP.md).
  const setActiveTab = useCallback((tab) => {
    setActiveTabState((prev) => {
      if (prev !== tab) {
        try { window.sessionStorage.setItem('niva.tab', tab); } catch { /* private mode */ }
      }
      return tab;
    });
    const hash = TAB_TO_HASH[tab];
    if (tab === 'vendor-store') {
      // Canonical storefront URL is #/vendors/<slug> — the slug was just saved
      // to sessionStorage by setSelectedVendorId (openStore sets it first).
      let slug = null;
      try { slug = window.sessionStorage.getItem('niva.vendor'); } catch { /* ignore */ }
      const target = slug ? `#/vendors/${encodeURIComponent(slug)}` : hash;
      if (target && window.location.hash !== target) window.location.hash = target;
      return;
    }
    if (hash && window.location.hash !== hash && !routerIsApplying()) {
      window.location.hash = hash; // fires hashchange → router applies state
    }
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Location & Society — the selection persists locally and is hydrated
  // from the real cities/societies tables on boot (Phase 3: the location
  // is always a real database row, never a fabricated mock — its dbId
  // feeds orders.delivery_society_id at checkout).
  const LOCATION_KEY = 'niva.location';
  // Remembering the city/society across visits is OPTIONAL (Preferences)
  // storage: refuse to read or write it until consent grants that category,
  // and re-write it on the page-load the moment consent is given.
  const consent = useConsent();
  const locationAllowed = consent?.preferences === true;
  const readStoredLocation = () => {
    if (!hasConsent('preferences')) return null;
    try { return JSON.parse(window.localStorage.getItem(LOCATION_KEY) || 'null'); } catch { return null; }
  };
  const [currentCity, setCurrentCity] = useState(() => readStoredLocation()?.city || CITIES_MOCK[0]);
  const [currentSociety, setCurrentSociety] = useState(() => readStoredLocation()?.society || SOCIETIES_MOCK[0]);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.searchSocieties('')
      .then((rows) => {
        if (cancelled || !Array.isArray(rows) || !rows.length) return;
        const stored = readStoredLocation();
        const target = rows.find((s) => s.id === stored?.society?.id) || rows[0];
        const shaped = api.societyShape(target);
        setCurrentSociety(shaped);
        // Keep the stored city only if it still matches the society's city;
        // otherwise derive it from the real row.
        setCurrentCity((prev) => (
          prev?.id === target.citySlug ? prev : api.cityFromSociety(target)
        ));
      })
      .catch(() => { /* offline — keep the stored/initial selection */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!locationAllowed) return; // optional storage stays untouched pre-consent
    try {
      window.localStorage.setItem(LOCATION_KEY, JSON.stringify({ society: currentSociety, city: currentCity }));
    } catch { /* private mode */ }
  }, [currentSociety, currentCity, locationAllowed]);

  // Vendor Marketplace — which vendor's storefront is currently open
  const [selectedVendorId, setSelectedVendorIdState] = useState(() => {
    try { return window.sessionStorage.getItem('niva.vendor') || null; } catch { return null; }
  });

  // Canonical URL for an open storefront is #/vendors/<slug> (shareable).
  const setSelectedVendorId = useCallback((id) => {
    setSelectedVendorIdState((prev) => {
      try {
        if (id) window.sessionStorage.setItem('niva.vendor', id);
        else window.sessionStorage.removeItem('niva.vendor');
      } catch { /* private mode */ }
      return id;
    });
    if (id) {
      const target = `#/vendors/${encodeURIComponent(id)}`;
      if (window.location.hash !== target) window.location.hash = target;
    }
  }, []);

  // Full-screen plant detail page — canonical URL #/plants/<id> (shareable).
  const [activePlantId, setActivePlantIdState] = useState(null);

  // Shop catalog section on #/plants — 'plants' | 'seeds' | 'pots'. One page,
  // one grid; the value drives the category selector, product source and the
  // relevant filter set (see ShopView).
  const [shopCatalog, setShopCatalog] = useState('plants');
  const setActivePlantId = useCallback((id) => {
    setActivePlantIdState(id);
    if (id) {
      const target = `#/plants/${encodeURIComponent(id)}`;
      if (window.location.hash !== target) window.location.hash = target;
    }
  }, []);

  // AUTH — real JWT session against the NIVA backend
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  // 'login' | 'signup' — lets /login and /signup deep links open the modal
  // directly in the right mode (AuthModal consumes + syncs it).
  const [authModalMode, setAuthModalMode] = useState('login');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  // Guest persistence: signed-out visitors keep their cart & wishlist across
  // refreshes (localStorage). Once authenticated the server rows are the
  // source of truth and these guest keys are cleared after the merge.
  const GUEST_CART_KEY = 'niva.guest.cart';
  const GUEST_WISHLIST_KEY = 'niva.guest.wishlist';
  const readGuestJson = (key, fallback) => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  };

  // Cart State (Mixed: Plants + Seeds + Pots + Services + Subscriptions)
  const [cart, setCart] = useState(() => readGuestJson(GUEST_CART_KEY, []));
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Wishlist Drawer State
  const [wishlist, setWishlist] = useState(() => readGuestJson(GUEST_WISHLIST_KEY, []));
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);

  // Modals Detail States
  const [selectedPlantModal, setSelectedPlantModal] = useState(null);
  const [selectedInspoModal, setSelectedInspoModal] = useState(null);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [activeServiceForBooking, setActiveServiceForBooking] = useState(null);

  // User Digital Garden & Gamification
  const [myGardenPlants, setMyGardenPlants] = useState(USER_INITIAL_GARDEN);
  const [userBadges, setUserBadges] = useState(GAMIFICATION_BADGES);
  const [userSubscription, setUserSubscription] = useState('Care Plus');

  // Active Orders (real order history from the backend)
  const [activeOrders, setActiveOrders] = useState([]);

  // Toast Notifications
  const [toasts, setToasts] = useState([]);

  // One toast per distinct event: an identical title+message within a short
  // window refreshes nothing and never stacks a duplicate card (StrictMode
  // double-invocations and rapid re-clicks both land here).
  const toastDedupeRef = useRef(new Map());
  const showToast = (title, message, type = 'success', action = null) => {
    const key = `${type}|${title}|${message || ''}`;
    const now = Date.now();
    const last = toastDedupeRef.current.get(key);
    if (last && now - last < 2500) return;
    if (toastDedupeRef.current.size > 20) toastDedupeRef.current.clear();
    toastDedupeRef.current.set(key, now);
    const id = now + Math.random();
    setToasts(prev => [...prev, { id, title, message, type, action }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  };

  const removeToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // Latest-state refs for merge logic (effects/event handlers read these
  // instead of stale closures).
  const cartRef = useRef(cart);
  cartRef.current = cart;
  const wishlistRef = useRef(wishlist);
  wishlistRef.current = wishlist;

  // Persist shopping state for guests only. Logged-in data lives on the
  // server; writing it here would risk leaking one account's cart into
  // another account's guest state on shared browsers.
  useEffect(() => {
    if (user) return;
    try { window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cart)); } catch { /* private mode */ }
  }, [cart, user]);
  useEffect(() => {
    if (user) return;
    try { window.localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(wishlist)); } catch { /* private mode */ }
  }, [wishlist, user]);
  const clearGuestShoppingKeys = () => {
    try {
      window.localStorage.removeItem(GUEST_CART_KEY);
      window.localStorage.removeItem(GUEST_WISHLIST_KEY);
    } catch { /* private mode */ }
  };

  // =====================================================================
  // AUTH — session restore, login/signup/logout, profile update
  // =====================================================================

  // Merge the guest shopping state with the account's server cart/wishlist.
  // Both directions: server rows fold into local state (the larger quantity
  // wins), and guest-only lines are pushed up to the server so a visitor's
  // cart & wishlist follow them through login. Best-effort per line — one
  // failed sync must not block the login itself.
  const mergeGuestDataWithServer = async () => {
    const localCart = cartRef.current;
    const localWishlist = wishlistRef.current;
    const [serverCart, serverWishlist] = await Promise.all([
      api.getCart(), api.getWishlistIds(),
    ]);

    const serverById = new Map(serverCart.map(i => [i.id, i]));

    // Guest-only cart lines: create them on the server at the larger of the
    // two quantities so nothing the visitor picked is lost (or duplicated).
    for (const item of localCart) {
      if (!isRealPlantId(item.id)) continue; // server cart only holds real plants
      const serverItem = serverById.get(item.id);
      try {
        if (!serverItem) await api.addCartItem(item.id, item.qty);
        else if (item.qty > serverItem.quantity) await api.setCartItemQty(item.id, item.qty);
      } catch { /* best-effort per line */ }
    }

    // Guest wishlist ids not yet on the server (toggle only when missing —
    // toggling an existing id would remove it).
    const wishSet = new Set(serverWishlist);
    for (const id of localWishlist) {
      if (!isRealPlantId(id) || wishSet.has(id)) continue;
      try { await api.toggleWishlist(id); } catch { /* best-effort */ }
    }

    // Functional updates: merge into whatever the LATEST state is. A resumed
    // Buy Now can addToCart between our read and this write — a snapshot
    // merge here would silently drop that item.
    setCart(prev => {
      const merged = [...prev];
      for (const item of serverCart) {
        const existing = merged.find(i => i.id === item.id);
        if (!existing) {
          merged.push({
            id: item.id, itemType: 'plant', name: item.name, price: item.price,
            qty: item.quantity, image: item.image,
            subtitle: [item.vendorName, item.size].filter(Boolean).join(' • ') || 'NIVA Plant',
          });
        } else if (item.quantity > existing.qty) {
          existing.qty = item.quantity;
        }
      }
      return merged;
    });
    setWishlist(prev => Array.from(new Set([...prev, ...serverWishlist])));
    clearGuestShoppingKeys();
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const restored = await api.restoreSession();
      if (cancelled) return;
      if (restored) {
        setUser(restored);
        // Pull server-persisted cart & wishlist into local state and push any
        // guest-only items up (a refresh with a live token merges both ways).
        try { await mergeGuestDataWithServer(); } catch { /* cart sync is best-effort */ }
      }
      if (!cancelled) setAuthReady(true);
    })();
    return () => { cancelled = true; };
  }, []);

  const login = async (email, password) => {
    const data = await api.login(email, password);
    setUser(data.user);
    setIsAuthModalOpen(false);
    try { await mergeGuestDataWithServer(); } catch { /* best-effort sync */ }
    return data.user;
  };

  const signupCustomer = async (payload) => {
    const data = await api.signup(payload);
    setUser(data.user);
    setIsAuthModalOpen(false);
    try { await mergeGuestDataWithServer(); } catch { /* best-effort sync */ }
    return data.user;
  };

  const logoutUser = () => {
    api.logout();
    setUser(null);
    setCart([]);
    setWishlist([]);
    setActiveOrders([]);
    // No toast: the navbar account chip and the guarded pages update in place.
  };

  const updateUserProfile = async (updates) => {
    const updated = await api.updateMe(updates);
    setUser(updated);
    return updated;
  };

  // Called after "become a vendor" — the backend re-issues the JWT with
  // role:'vendor'; refresh the cached user so role-gated UI updates.
  const refreshMe = async () => {
    const me = await api.fetchMe();
    setUser(me);
    return me;
  };

  // =====================================================================
  // PURCHASE GATE — guests browse, cart and wishlist freely; login is only
  // required at purchase intent (checkout / Buy Now). The intent is parked
  // while the auth modal is open and resumed after a successful sign-in —
  // never auto-submitted: the customer still reviews and places the order.
  // =====================================================================
  const pendingIntentRef = useRef(null);

  const requireAuthForPurchase = (intent) => {
    if (user) return true;
    pendingIntentRef.current = intent;
    setIsCartOpen(false);
    setIsCheckoutModalOpen(false);
    setIsAuthModalOpen(true);
    // No toast: the auth modal opens immediately and explains itself.
    return false;
  };

  // Cart drawer / deep-link checkout entry point.
  const requestCheckout = () => {
    if (!requireAuthForPurchase({ type: 'checkout' })) return;
    setIsCartOpen(false);
    setIsCheckoutModalOpen(true);
  };

  // "Buy Now" entry point — preserves the selected product + quantity across
  // the login step, then returns the customer to checkout with it in cart.
  const buyNow = (item, qty = 1) => {
    if (!requireAuthForPurchase({ type: 'buy-now', item, qty })) return;
    addToCart(item, qty, 'plant', { silent: true });
    setIsCheckoutModalOpen(true);
  };

  // Resume (or drop) the parked purchase once the auth modal closes.
  // Successful login → back to the purchase flow with the selection intact.
  // Cancelled/failed login → drop the intent only; cart & wishlist are never
  // cleared here (the guest keys already persist them).
  useEffect(() => {
    if (isAuthModalOpen) return;
    const intent = pendingIntentRef.current;
    if (!intent) return;
    pendingIntentRef.current = null;
    if (!user) return; // modal closed without logging in
    if (intent.type === 'buy-now') {
      addToCart(intent.item, intent.qty, 'plant');
      setIsCheckoutModalOpen(true);
    } else if (intent.type === 'checkout') {
      setIsCheckoutModalOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthModalOpen, user]);

  // ESCAPE closes the topmost dismissible overlay (checkout, product/inspo
  // modals, booking, tracker, location, auth, profile, cart & wishlist
  // drawers). Order confirmation/details own local state and handle
  // Escape themselves. Backdrop-click already dismissed each of these, so
  // Escape mirrors the existing dismiss affordance — it never removes a
  // required confirmation, it only closes it the same way the ✕ does.
  useEffect(() => {
    const onKeydown = (e) => {
      if (e.key !== 'Escape') return;
      if (isCheckoutModalOpen) { setIsCheckoutModalOpen(false); return; }
      if (selectedPlantModal) { setSelectedPlantModal(null); return; }
      if (selectedInspoModal) { setSelectedInspoModal(null); return; }
      if (isBookingModalOpen) { setIsBookingModalOpen(false); return; }
      if (isLocationModalOpen) { setIsLocationModalOpen(false); return; }
      if (isProfileModalOpen) { setIsProfileModalOpen(false); return; }
      if (isAuthModalOpen) { setIsAuthModalOpen(false); return; }
      if (isCartOpen) { setIsCartOpen(false); return; }
      if (isWishlistOpen) { setIsWishlistOpen(false); return; }
    };
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  }, [isCheckoutModalOpen, selectedPlantModal, selectedInspoModal,
      isBookingModalOpen, isLocationModalOpen,
      isProfileModalOpen, isAuthModalOpen, isCartOpen, isWishlistOpen]);

  // Expired/revoked session: drop to a logged-out state safely instead of
  // firing failing requests everywhere. Guest cart/wishlist persistence
  // takes over from here, so nothing the customer was holding is lost.
  useEffect(() => {
    api.setOnAuthLost(() => {
      setUser(null);
      setActiveOrders([]);
      setIsCheckoutModalOpen(false);
      setIsCartOpen(false);
      showToast('Session expired', 'Please log in again to continue.', 'info');
    });
  }, []);

  // =====================================================================
  // CART — local state is the UI source of truth; plant items also
  // persist to the server cart for logged-in users.
  // =====================================================================

  const syncAddToServer = (id, qty) => {
    if (user && isRealPlantId(id)) {
      api.addCartItem(id, qty).catch(() => {});
    }
  };

  // Add to cart is SILENT by design: the cart badge count and the item's own
  // button state are the feedback. No toast, no drawer, no popup — the
  // customer opens the cart when they choose to.
  const addToCart = (item, qty = 1, itemType = 'plant') => {
    setCart(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        return prev.map(i => i.id === item.id ? { ...i, qty: i.qty + qty } : i);
      } else {
        return [
          ...prev,
          {
            id: item.id,
            itemType: itemType || item.itemType || 'plant',
            name: item.name || item.title,
            price: item.discountedBundlePrice || item.price || item.pricePerMonth,
            qty: qty,
            image: item.image,
            subtitle: item.subtitle || item.size || item.material || item.seedCount || 'Urban item',
          }
        ];
      }
    });

    syncAddToServer(item.id, qty);
  };

  const addMultipleToCart = (itemsList, bundleTitle = 'Garden Lookbook') => {
    itemsList.forEach(prod => {
      setCart(prev => {
        const existing = prev.find(i => i.id === prod.id);
        if (existing) {
          return prev.map(i => i.id === prod.id ? { ...i, qty: i.qty + (prod.qty || 1) } : i);
        } else {
          return [
            ...prev,
            {
              id: prod.id,
              itemType: prod.itemType || 'plant',
              name: prod.name,
              price: prod.price,
              qty: prod.qty || 1,
              image: prod.image || 'https://images.unsplash.com/photo-1545241047-6083a3684587?auto=format&fit=crop&w=400&q=80',
              subtitle: 'Bundle Item',
            }
          ];
        }
      });
      syncAddToServer(prod.id, prod.qty || 1);
    });

    // Silent like every other cart add — no confetti burst, no toast, no
    // drawer. The cart badge is the feedback. `bundleTitle` stays for
    // call-site clarity.
    void bundleTitle;
  };

  const removeFromCart = (id) => {
    setCart(prev => prev.filter(i => i.id !== id));
    if (user && isRealPlantId(id)) api.removeCartItem(id).catch(() => {});
  };

  const updateCartQty = (id, delta) => {
    setCart(prev => {
      return prev
        .map(i => {
          if (i.id === id) {
            const newQty = i.qty + delta;
            return newQty > 0 ? { ...i, qty: newQty } : null;
          }
          return i;
        })
        .filter(Boolean);
    });
    if (user && isRealPlantId(id)) {
      const item = cart.find(i => i.id === id);
      const newQty = (item?.qty || 0) + delta;
      if (newQty <= 0) api.removeCartItem(id).catch(() => {});
      else api.setCartItemQty(id, newQty).catch(() => {});
    }
  };

  const clearCart = () => {
    setCart([]);
    if (user) {
      // Server cart items were already removed at checkout; clear leftovers.
      api.getCart().then(items => {
        items.forEach(i => api.removeCartItem(i.id).catch(() => {}));
      }).catch(() => {});
    }
  };

  // Wishlist is SILENT by design: the heart icon and the wishlist badge are
  // the feedback. Nothing opens and nothing pops up.
  const toggleWishlist = (id) => {
    const exists = wishlist.includes(id);
    if (exists) {
      setWishlist(prev => prev.filter(x => x !== id));
    } else {
      setWishlist(prev => (prev.includes(id) ? prev : [...prev, id]));
    }
    if (user && isRealPlantId(id)) {
      api.toggleWishlist(id).catch(() => {});
    }
  };

  const clearWishlist = () => {
    setWishlist([]);
    // Also clear the server wishlist so items don't reappear after reload.
    if (user) api.clearWishlistServer().catch(() => {});
  };

  // Cart Calculations — mirrors backend/src/pricing.js exactly (free
  // delivery at ₹1,499+, flat ₹300 society discount above ₹2,500). The
  // server recomputes all of this from DB prices at checkout; these values
  // are the pre-login estimate shown in the cart/checkout UI.
  const cartSubtotal = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const hasService = cart.some(i => i.itemType === 'service');
  const cartDeliveryFee = cartSubtotal >= 1499 || cart.length === 0 ? 0 : 99;
  const cartDiscount = cartSubtotal > 2500 ? 300 : 0;
  const cartInstallationFee = hasService ? 0 : 0; // free if service package included
  const cartTotal = Math.max(0, cartSubtotal - cartDiscount + cartDeliveryFee + cartInstallationFee);
  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);

  // Digital Garden Care Actions
  const waterPlant = (plantId) => {
    setMyGardenPlants(prev => prev.map(p => {
      if (p.id === plantId || p.plantId === plantId) {
        return {
          ...p,
          lastWateredDaysAgo: 0,
          healthStatus: 'Thriving & Hydrated',
          healthScore: Math.min(100, (p.healthScore || 90) + 4),
        };
      }
      return p;
    }));

    try {
      confetti({ particleCount: 40, spread: 45, origin: { y: 0.6 } });
    } catch (e) {}
    // Watering state is visible on the card itself — no toast.
  };

  // Water the whole garden in ONE state update with ONE confetti burst. (The
  // dashboard used to loop waterPlant() per plant, which fired a toast +
  // confetti for every card — a popup storm from a single click.)
  const waterAllPlants = () => {
    setMyGardenPlants(prev => prev.map(p => ({
      ...p,
      lastWateredDaysAgo: 0,
      healthStatus: 'Thriving & Hydrated',
      healthScore: Math.min(100, (p.healthScore || 90) + 4),
    })));
    try {
      confetti({ particleCount: 40, spread: 45, origin: { y: 0.6 } });
    } catch (e) {}
  };

  const fertilizePlant = (plantId) => {
    setMyGardenPlants(prev => prev.map(p => {
      if (p.id === plantId || p.plantId === plantId) {
        return {
          ...p,
          lastFertilizedDaysAgo: 0,
          healthScore: Math.min(100, (p.healthScore || 90) + 6),
        };
      }
      return p;
    }));
  };

  const addPlantToGarden = (plant) => {
    const newPlant = {
      id: `my-${plant.id}-${Date.now()}`,
      plantId: plant.id,
      nickname: plant.name.split(' ')[0],
      name: plant.name,
      location: 'Apartment Balcony',
      purchaseDate: 'Today',
      healthScore: 98,
      healthStatus: 'Thriving',
      lastWateredDaysAgo: 0,
      waterEveryDays: 7,
      lastFertilizedDaysAgo: 0,
      fertilizeEveryDays: 30,
      image: plant.image,
      journal: [
        {
          day: 'Day 1',
          date: 'Today',
          note: 'Adopted from NIVA and added to My Garden space!',
          image: plant.image,
        }
      ]
    };

    setMyGardenPlants(prev => [newPlant, ...prev]);

    // Check achievement unlock
    if (myGardenPlants.length + 1 >= 5) {
      setUserBadges(prev => prev.map(b => b.id === 'badge-10-plants' ? { ...b, unlocked: true, date: 'Just now' } : b));
    }

    try {
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.5 } });
    } catch (e) {}
  };

  // Add a plant the user already owns (not adopted from the shop) to their
  // digital garden. Same data shape as shop-adopted plants so every tab
  // (watering, journal, badges) treats it identically.
  const addCustomPlantToGarden = ({ name, nickname, location, image, waterEveryDays }) => {
    const plantName = (name || '').trim();
    if (!plantName) return false;
    const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1614594975525-e45190c55d0b?auto=format&fit=crop&w=800&q=80';
    const newPlant = {
      id: `my-custom-${Date.now()}`,
      plantId: null,
      nickname: (nickname || '').trim() || plantName.split(' ')[0],
      name: plantName,
      location: (location || '').trim() || 'My Home',
      purchaseDate: 'Today',
      healthScore: 90,
      healthStatus: 'Thriving',
      lastWateredDaysAgo: 0,
      waterEveryDays: Number(waterEveryDays) || 7,
      lastFertilizedDaysAgo: 0,
      fertilizeEveryDays: 30,
      image: image || FALLBACK_IMAGE,
      journal: [
        { day: 'Day 1', date: 'Today', note: `${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} — added to My Garden space!`, image: image || FALLBACK_IMAGE },
      ],
    };
    setMyGardenPlants(prev => [newPlant, ...prev]);

    // Same achievement check as shop adoption.
    if (myGardenPlants.length + 1 >= 5) {
      setUserBadges(prev => prev.map(b => b.id === 'badge-10-plants' ? { ...b, unlocked: true, date: 'Just now' } : b));
    }

    // The add-plant dialog closes and the new card appears in the grid —
    // that is the confirmation, so nothing pops up.
    return true;
  };

  // Append a real milestone photo to a plant's journal. The dashboard renders
  // the entry immediately from this list — no "Photo Added" toast claiming a
  // save that never happened.
  const addJournalEntry = (plantId, { note, image }) => {
    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    setMyGardenPlants(prev => prev.map(p => {
      if (p.id !== plantId) return p;
      const entries = p.journal || [];
      return {
        ...p,
        journal: [
          ...entries,
          {
            day: `Day ${(entries.length + 1) * 30}`,
            date: today,
            note: note || 'New growth milestone recorded.',
            image: image || p.image,
          },
        ],
      };
    }));
  };

  // Sync purchased plants into the My Garden dashboard — the post-purchase
  // guide promises this ("We have automatically synced your new plants…"),
  // so make it real: one garden entry per unit ordered, with a Day-1 journal
  // note naming the order. Guarded per order id so a retry or duplicate
  // receipt can never double-add the same purchase.
  const syncedOrderIdsRef = useRef(new Set());
  const syncOrderedPlantsToGarden = (orderId, items) => {
    if (!orderId || syncedOrderIdsRef.current.has(orderId)) return 0;
    syncedOrderIdsRef.current.add(orderId);

    const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1614594975525-e45190c55d0b?auto=format&fit=crop&w=800&q=80';
    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const newPlants = [];
    // Per-plant sequence number: a vendor-split order repeats the same plant
    // id across its order rows, so `item.id + i` alone produced duplicate
    // React keys (and duplicate-looking garden cards).
    let seq = 0;
    (items || [])
      .filter(i => i.itemType === 'plant')
      .forEach(item => {
        const copies = Math.min(Math.max(Number(item.qty) || 1, 1), 5);
        for (let i = 0; i < copies; i++) {
          newPlants.push({
            id: `my-order-${orderId}-${item.id || 'plant'}-${seq++}`,
            plantId: item.id || null,
            nickname: (item.name || 'Plant').split(' ')[0],
            name: item.name || 'Plant',
            location: 'My Home',
            purchaseDate: today,
            healthScore: 95,
            healthStatus: 'Thriving',
            lastWateredDaysAgo: 0,
            waterEveryDays: 7,
            lastFertilizedDaysAgo: 0,
            fertilizeEveryDays: 30,
            image: item.image || FALLBACK_IMAGE,
            journal: [
              { day: 'Day 1', date: today, note: `Arrived with order ${orderId} 🌱`, image: item.image || FALLBACK_IMAGE },
            ],
          });
        }
      });

    if (!newPlants.length) return 0;
    setMyGardenPlants(prev => [...newPlants, ...prev]);

    if (myGardenPlants.length + newPlants.length >= 5) {
      setUserBadges(prev => prev.map(b => b.id === 'badge-10-plants' ? { ...b, unlocked: true, date: 'Just now' } : b));
    }

    // Surfaced on the order confirmation screen ("synced your new plants"),
    // not as a toast over the receipt.
    return newPlants.length;
  };

  // =====================================================================
  // ORDERS — real checkout against the backend (per-vendor order split,
  // stock validation & decrement server-side), plus order history.
  // =====================================================================

  const ORDERS_PAGE_SIZE = 10;
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState(null);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const ordersLoadedRef = useRef(0);

  // Server order → the shape My Orders / tracking render. Everything here
  // comes from persisted backend records (never local mock state).
  const mapServerOrder = (o) => ({
    id: o.id,
    dbId: o.id,
    date: new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    createdAt: o.createdAt,
    vendorName: o.vendorName,
    vendorSlug: o.vendorSlug,
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    paymentReference: o.paymentReference || null,
    // Server-computed customer cancel eligibility (see PATCH /api/orders/:id/status).
    customerCanCancel: o.customerCanCancel === true,
    deliverySlot: o.deliverySlot || null,
    events: o.events || [],
    items: o.items.map(i => ({
      id: i.plantId || i.id,
      itemType: 'plant',
      name: i.plantName,
      price: i.unitPrice,
      qty: i.quantity,
      image: i.image,
    })),
    total: o.totalAmount,
    subtotal: o.subtotal,
    discountAmount: o.discountAmount || 0,
    deliveryFee: o.deliveryFee || 0,
    installationFee: o.installationFee || 0,
    deliveryAddress: o.deliveryAddress || 'Pickup from store',
    deliveryType: o.deliveryType,
    progressStep: ORDER_STATUS_TO_STEP[o.status] ?? 1,
  });

  const refreshMyOrders = async ({ silent = false } = {}) => {
    if (!user) return;
    setOrdersLoading(true);
    try {
      const serverOrders = await api.getMyOrders({ limit: ORDERS_PAGE_SIZE, offset: 0 });
      ordersLoadedRef.current = serverOrders.length;
      setActiveOrders(serverOrders.map(mapServerOrder));
      setOrdersHasMore(serverOrders.length === ORDERS_PAGE_SIZE);
      setOrdersError(null);
    } catch (err) {
      // Keep the error visible so My Orders can show a retry instead of
      // silently presenting an empty list as "no orders yet".
      setOrdersError(err.message || 'Could not load orders');
      if (!silent) showToast('Could not load orders', err.message, 'error');
    } finally {
      setOrdersLoading(false);
    }
  };

  const loadMoreOrders = async () => {
    if (!user || ordersLoading) return;
    setOrdersLoading(true);
    try {
      const more = await api.getMyOrders({ limit: ORDERS_PAGE_SIZE, offset: ordersLoadedRef.current });
      ordersLoadedRef.current += more.length;
      setActiveOrders(prev => [...prev, ...more.map(mapServerOrder)]);
      setOrdersHasMore(more.length === ORDERS_PAGE_SIZE);
      setOrdersError(null);
    } catch (err) {
      setOrdersError(err.message || 'Could not load orders');
    } finally {
      setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (user) refreshMyOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Duplicate-submission guards: only one checkout in flight at a time, and
  // a per-checkout clientReference so a retry of the same cart replays the
  // server-side order instead of creating a second one.
  const orderSubmitRef = useRef(false);
  const orderKeyRef = useRef({ snapshot: null, key: null });

  const placeOrder = async (orderDetails) => {
    if (!user) {
      // Defense in depth — CartDrawer/Buy Now already gate before this —
      // park the checkout so login resumes it instead of dead-ending.
      pendingIntentRef.current = { type: 'checkout' };
      setIsCheckoutModalOpen(false);
      setIsAuthModalOpen(true);
      return null;
    }
    if (orderSubmitRef.current) return null; // already submitting
    if (!cart.length) {
      showToast('Cart is empty', 'Add something to your cart first.', 'error');
      return null;
    }

    // Idempotency key: stable while the cart is unchanged, regenerated as
    // soon as the customer edits the cart.
    const snapshot = JSON.stringify(cart.map(i => [i.id, i.qty]));
    if (orderKeyRef.current.snapshot !== snapshot) {
      const key = (window.crypto && window.crypto.randomUUID)
        ? window.crypto.randomUUID()
        : `ref-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      orderKeyRef.current = { snapshot, key };
    }

    // Every cart line goes to the backend: plants, seeds and pots all exist
    // as real rows (UUID or catalog slug), and the server resolves both.
    const payload = {
      items: cart.map(i => ({ plantId: i.id, quantity: i.qty })),
      deliveryType: orderDetails.deliveryType || 'delivery',
      deliveryAddress: orderDetails.address || `${currentSociety.name}, ${currentCity.name}`,
      deliverySocietyId: currentSociety?.dbId || null,
      paymentMethod: orderDetails.paymentMethod || 'cod',
      deliverySlot: orderDetails.deliverySlot || null,
      // Boolean choice only — the ₹1,499 price is applied server-side.
      includeInstallation: orderDetails.includeGardener === true,
      clientReference: orderKeyRef.current.key,
    };

    orderSubmitRef.current = true;
    try {
      // Backend persists order(s) + item snapshots + the first fulfilment
      // event in one transaction. No confirmation is shown unless this
      // succeeds — a failed checkout never fabricates an order id.
      const res = await api.placeOrder(payload);
      const orders = res.orders || [];
      if (!orders.length) throw new Error('The order was not created. Please try again.');

      // Explicit demo checkout can record its no-money provider outcomes
      // before the cart is cleared or the checkout is dismissed. If the API
      // request fails, the stable clientReference lets a retry replay these
      // same saved orders instead of creating duplicates.
      const paymentTransactions = typeof orderDetails.processPayments === 'function'
        ? await orderDetails.processPayments(orders)
        : [];
      const finalizedOrders = orders.map((o) => {
        const transaction = paymentTransactions.find((p) => p.orderId === o.id);
        return transaction ? {
          ...o,
          paymentStatus: transaction.orderPaymentStatus || o.paymentStatus,
          paymentReference: transaction.providerReference || o.paymentReference,
        } : o;
      });

      const first = finalizedOrders[0];
      const receiptItems = finalizedOrders.flatMap(o => o.items.map(i => ({
        id: i.plantId, itemType: 'plant', name: i.plantName,
        price: i.unitPrice, qty: i.quantity, image: i.image,
      })));

      // Receipt built exclusively from the persisted backend records —
      // totals come from the stored per-order money breakdown, summed
      // across the vendor split, never from anything this client computed.
      const sumField = (f) => finalizedOrders.reduce((s, o) => s + Number(o[f] || 0), 0);
      const newOrder = {
        id: first.id,
        orderIds: finalizedOrders.map(o => o.id),
        createdAt: first.createdAt,
        date: new Date(first.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
        items: receiptItems,
        subtotal: sumField('subtotal'),
        discountAmount: sumField('discountAmount'),
        deliveryFee: sumField('deliveryFee'),
        installationFee: sumField('installationFee'),
        total: sumField('totalAmount'),
        deliveryAddress: payload.deliveryAddress,
        deliverySlot: first.deliverySlot || orderDetails.deliverySlot || null,
        status: first.status,
        progressStep: ORDER_STATUS_TO_STEP[first.status] ?? 1,
        paymentStatus: first.paymentStatus,
        paymentMethod: first.paymentMethod,
        paymentReference: first.paymentReference || null,
        paymentTransactions,
        vendorName: first.vendorName,
        deliveryType: first.deliveryType,
        events: first.events || [],
        gardenerBooked: orderDetails.includeGardener || hasService,
      };

      // The post-purchase guide promises ordered plants sync into My Garden.
      // Backend splits orders per vendor — sync plants from ALL of them.
      const syncedFromOrders = syncOrderedPlantsToGarden(first.id, receiptItems);
      newOrder.plantsSynced = syncedFromOrders;

      orderKeyRef.current = { snapshot: null, key: null };
      clearCart();
      setIsCheckoutModalOpen(false);
      // Make the new order visible in My Orders immediately.
      await refreshMyOrders({ silent: true });

      try {
        confetti({ particleCount: 100, spread: 80, origin: { y: 0.6 } });
      } catch (e) {}

      return newOrder;
    } catch (err) {
      // Rethrow so CheckoutModal can show the server's reason inline in the
      // form. A toast here would duplicate that message in the corner.
      throw err;
    } finally {
      orderSubmitRef.current = false;
    }
  };

  // Service booking is real: BookingModal posts to /api/services/bookings via
  // bookVendorService() and surfaces the server's response (or its error). The
  // old local simulation — an invented gardener, a fake live GPS tracker and a
  // "dispatched" toast — is gone; customers track genuine status in
  // My Orders → Services.

  return (
    <GardenContext.Provider
      value={{
        activeTab,
        setActiveTab,
        searchQuery,
        setSearchQuery,
        currentCity,
        setCurrentCity,
        currentSociety,
        setCurrentSociety,
        isLocationModalOpen,
        setIsLocationModalOpen,
        selectedVendorId,
        setSelectedVendorId,
        activePlantId,
        setActivePlantId,
        shopCatalog,
        setShopCatalog,
        // auth
        user,
        authReady,
        login,
        signupCustomer,
        logoutUser,
        updateUserProfile,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authModalMode,
        setAuthModalMode,
        isProfileModalOpen,
        setIsProfileModalOpen,
        refreshMe,
        refreshMyOrders,
        requestCheckout,
        buyNow,
        // cart
        cart,
        addToCart,
        addMultipleToCart,
        removeFromCart,
        updateCartQty,
        clearCart,
        cartSubtotal,
        cartDiscount,
        cartDeliveryFee,
        cartInstallationFee,
        cartTotal,
        cartCount,
        isCartOpen,
        setIsCartOpen,
        wishlist,
        toggleWishlist,
        clearWishlist,
        isWishlistOpen,
        setIsWishlistOpen,
        selectedPlantModal,
        setSelectedPlantModal,
        selectedInspoModal,
        setSelectedInspoModal,
        isCheckoutModalOpen,
        setIsCheckoutModalOpen,
        isBookingModalOpen,
        setIsBookingModalOpen,
        activeServiceForBooking,
        setActiveServiceForBooking,
        myGardenPlants,
        waterPlant,
        waterAllPlants,
        fertilizePlant,
        addPlantToGarden,
        addCustomPlantToGarden,
        addJournalEntry,
        userBadges,
        userSubscription,
        setUserSubscription,
        activeOrders,
        ordersLoading,
        ordersError,
        ordersHasMore,
        loadMoreOrders,
        placeOrder,
        toasts,
        showToast,
        removeToast,
      }}
    >
      {children}
    </GardenContext.Provider>
  );
}

export function useGarden() {
  const context = useContext(GardenContext);
  if (!context) {
    throw new Error('useGarden must be used within a GardenProvider');
  }
  return context;
}

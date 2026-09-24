import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { TAB_TO_HASH, routerIsApplying } from '../lib/router';
import { 
  PLANTS_DATA, 
  SEEDS_DATA, 
  POTS_AND_SUPPLIES, 
  SERVICES_DATA, 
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
  
  // Location & Society
  const [currentCity, setCurrentCity] = useState(CITIES_MOCK[0]);
  const [currentSociety, setCurrentSociety] = useState(SOCIETIES_MOCK[0]);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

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

  // Cart State (Mixed: Plants + Seeds + Pots + Services + Subscriptions)
  const [cart, setCart] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Wishlist Drawer State
  const [wishlist, setWishlist] = useState([]);
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);

  // Modals Detail States
  const [selectedPlantModal, setSelectedPlantModal] = useState(null);
  const [selectedInspoModal, setSelectedInspoModal] = useState(null);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [activeServiceForBooking, setActiveServiceForBooking] = useState(null);
  const [isGardenerTrackerOpen, setIsGardenerTrackerOpen] = useState(false);
  const [activeGardenerBooking, setActiveGardenerBooking] = useState(null);

  // User Digital Garden & Gamification
  const [myGardenPlants, setMyGardenPlants] = useState(USER_INITIAL_GARDEN);
  const [userBadges, setUserBadges] = useState(GAMIFICATION_BADGES);
  const [userSubscription, setUserSubscription] = useState('Care Plus');

  // Active Orders (real order history from the backend)
  const [activeOrders, setActiveOrders] = useState([]);

  // Toast Notifications
  const [toasts, setToasts] = useState([]);

  const showToast = (title, message, type = 'success', action = null) => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, title, message, type, action }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  };

  const removeToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // =====================================================================
  // AUTH — session restore, login/signup/logout, profile update
  // =====================================================================

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const restored = await api.restoreSession();
      if (cancelled) return;
      if (restored) {
        setUser(restored);
        // Pull server-persisted cart & wishlist into local state.
        try {
          const [serverCart, serverWishlist] = await Promise.all([
            api.getCart(), api.getWishlistIds(),
          ]);
          setCart(prev => {
            const merged = [...prev];
            for (const item of serverCart) {
              if (!merged.some(i => i.id === item.id)) {
                merged.push({
                  id: item.id,
                  itemType: 'plant',
                  name: item.name,
                  price: item.price,
                  qty: item.quantity,
                  image: item.image,
                  subtitle: [item.vendorName, item.size].filter(Boolean).join(' • ') || 'NIVA Plant',
                });
              }
            }
            return merged;
          });
          setWishlist(prev => Array.from(new Set([...prev, ...serverWishlist])));
        } catch { /* cart sync is best-effort */ }
      }
      if (!cancelled) setAuthReady(true);
    })();
    return () => { cancelled = true; };
  }, []);

  const login = async (email, password) => {
    const data = await api.login(email, password);
    setUser(data.user);
    setIsAuthModalOpen(false);
    try {
      const [serverCart, serverWishlist] = await Promise.all([api.getCart(), api.getWishlistIds()]);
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
    } catch { /* best-effort sync */ }
    return data.user;
  };

  const signupCustomer = async (payload) => {
    const data = await api.signup(payload);
    setUser(data.user);
    setIsAuthModalOpen(false);
    return data.user;
  };

  const logoutUser = () => {
    api.logout();
    setUser(null);
    setCart([]);
    setWishlist([]);
    setActiveOrders([]);
    showToast('Logged out', 'See you soon! 🌱');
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
  // CART — local state is the UI source of truth; plant items also
  // persist to the server cart for logged-in users.
  // =====================================================================

  const syncAddToServer = (id, qty) => {
    if (user && isRealPlantId(id)) {
      api.addCartItem(id, qty).catch(() => {});
    }
  };

  // ONE confirmation per add-to-cart: a single toast with a View Cart action.
  // `silent` suppresses the toast for bulk/Buy-Now flows that show their own.
  const lastCartToastAt = useRef(0);
  const addToCart = (item, qty = 1, itemType = 'plant', opts = {}) => {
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
    if (opts.silent) return;
    const now = Date.now();
    if (now - lastCartToastAt.current < 1200) return; // rapid re-clicks: don't stack duplicate popups
    lastCartToastAt.current = now;
    showToast(
      `${item.name || item.title} added to cart ✓`,
      'Reserve it now — checkout whenever you are ready.',
      'success',
      { label: 'View Cart →', onClick: () => setIsCartOpen(true) },
    );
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

    try {
      confetti({ particleCount: 60, spread: 60, origin: { y: 0.7 } });
    } catch (e) {}

    // ONE summary confirmation (per-item toasts are silenced in addToCart).
    showToast(
      'Garden lookbook added ✓',
      `${itemsList.length} items from ${bundleTitle} are in your cart.`,
      'success',
      { label: 'View Cart →', onClick: () => setIsCartOpen(true) },
    );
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

  const toggleWishlist = (id) => {
    setWishlist(prev => {
      const exists = prev.includes(id);
      if (exists) {
        showToast('Removed from Wishlist', 'Item removed from your wishlist.');
        return prev.filter(x => x !== id);
      } else {
        showToast(
          'Saved to Wishlist ❤️', 
          'Added to your saved wishlist.', 
          'success', 
          { label: 'Open Wishlist →', onClick: () => setIsWishlistOpen(true) }
        );
        return [...prev, id];
      }
    });
    if (user && isRealPlantId(id)) {
      api.toggleWishlist(id).catch(() => {});
    }
  };

  const clearWishlist = () => {
    setWishlist([]);
    // Also clear the server wishlist so items don't reappear after reload.
    if (user) api.clearWishlistServer().catch(() => {});
  };

  // Cart Calculations
  const cartSubtotal = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const hasService = cart.some(i => i.itemType === 'service');
  const cartDeliveryFee = cartSubtotal > 1499 || cart.length === 0 ? 0 : 99;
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

    showToast('Plant Watered! 💧', 'Monty says thank you for the fresh drink.');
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
    showToast('Nutrient Tonic Given! 🌿', 'Plant received organic seaweed tonic.');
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

    showToast('Added to My Garden! 🏡', `${plant.name} is now tracked in your digital garden.`);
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

    showToast('Added to My Garden! 🏡', `${newPlant.nickname} is now tracked in your digital garden.`);
    return true;
  };

  // =====================================================================
  // ORDERS — real checkout against the backend (per-vendor order split,
  // stock validation & decrement server-side), plus order history.
  // =====================================================================

  const refreshMyOrders = async () => {
    if (!user) return;
    try {
      const serverOrders = await api.getMyOrders();
      setActiveOrders(serverOrders.map(o => ({
        id: o.id,
        dbId: o.id,
        date: new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
        vendorName: o.vendorName,
        vendorSlug: o.vendorSlug,
        status: o.status,
        paymentStatus: o.paymentStatus,
        items: o.items.map(i => ({
          id: i.plantId || i.id,
          itemType: 'plant',
          name: i.plantName,
          price: i.unitPrice,
          qty: i.quantity,
          image: i.image,
        })),
        total: o.totalAmount,
        deliveryAddress: o.deliveryAddress || 'Pickup from store',
        deliveryType: o.deliveryType,
        progressStep: ORDER_STATUS_TO_STEP[o.status] ?? 1,
      })));
    } catch (err) {
      showToast('Could not load orders', err.message, 'error');
    }
  };

  useEffect(() => {
    if (user) refreshMyOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const placeOrder = async (orderDetails) => {
    if (!user) {
      setIsCheckoutModalOpen(false);
      setIsAuthModalOpen(true);
      showToast('Login required', 'Please log in to place your order.', 'info');
      return null;
    }

    const plantItems = cart.filter(i => i.itemType === 'plant' && isRealPlantId(i.id));
    const nonPlantItems = cart.filter(i => !(i.itemType === 'plant' && isRealPlantId(i.id)));

    if (plantItems.length === 0 && nonPlantItems.length === 0) {
      showToast('Cart is empty', 'Add something to your cart first.', 'error');
      return null;
    }

    const payload = {
      items: plantItems.map(i => ({ plantId: i.id, quantity: i.qty })),
      deliveryType: orderDetails.deliveryType || 'delivery',
      deliveryAddress: orderDetails.address || `${currentSociety.name}, ${currentCity.name}`,
      deliverySocietyId: currentSociety?.dbId || null,
      paymentMethod: orderDetails.paymentMethod || 'cod',
    };

    try {
      let orders;
      if (plantItems.length) {
        const res = await api.placeOrder(payload);
        orders = res.orders;
      }

      // Build the local receipt object compatible with OrderSuccessModal.
      const first = orders?.[0];
      const newOrder = {
        id: first ? first.id : `LOCAL-${Date.now()}`,
        date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
        items: [...(first ? first.items.map(i => ({
          id: i.plantId, itemType: 'plant', name: i.plantName,
          price: i.unitPrice, qty: i.quantity, image: i.image,
        })) : []), ...nonPlantItems],
        total: first ? first.totalAmount : cartTotal,
        deliveryAddress: payload.deliveryAddress,
        deliverySlot: orderDetails.deliverySlot || 'Tomorrow, 10 AM – 2 PM',
        status: 'pending',
        progressStep: 1,
        paymentStatus: first?.paymentStatus || 'pending',
        vendorName: first?.vendorName,
        gardenerBooked: orderDetails.includeGardener || hasService,
      };

      clearCart();
      setIsCheckoutModalOpen(false);
      await refreshMyOrders();

      try {
        confetti({ particleCount: 100, spread: 80, origin: { y: 0.6 } });
      } catch (e) {}

      return newOrder;
    } catch (err) {
      showToast('Order failed', err.message, 'error');
      return null;
    }
  };

  // Book Independent Service (local simulation — services are not yet
  // backed by the service_bookings API; marketplace is fully real).
  const bookService = (serviceData) => {
    const booking = {
      id: `SRV-${Math.floor(100000 + Math.random() * 900000)}`,
      service: serviceData.service,
      date: serviceData.date || 'Tomorrow',
      timeSlot: serviceData.timeSlot || '02:00 PM – 04:00 PM',
      address: `${currentSociety.name}, ${currentCity.name}`,
      status: 'Gardener Assigned',
      gardener: {
        name: 'Ramesh Kumar',
        rating: 4.9,
        visits: '640+ visits',
        photo: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
        phone: '+91 98184 21901',
        etaMinutes: 18,
        vehicle: 'Electric Scooter (UP 16 ET 8821)',
        currentLocation: 'Sector 93 Express Highway (1.2 km away)',
      }
    };

    setActiveGardenerBooking(booking);
    setIsBookingModalOpen(false);
    setIsGardenerTrackerOpen(true);

    showToast('Gardener Dispatched! 🛵', 'Ramesh Kumar is on the way to your society.');
  };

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
        isGardenerTrackerOpen,
        setIsGardenerTrackerOpen,
        activeGardenerBooking,
        bookService,
        myGardenPlants,
        waterPlant,
        fertilizePlant,
        addPlantToGarden,
        addCustomPlantToGarden,
        userBadges,
        userSubscription,
        setUserSubscription,
        activeOrders,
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

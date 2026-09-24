import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useGarden } from '../../context/GardenContext';
import NivaLogo from '../brand/NivaLogo';
import { SEEDS_DATA } from '../../data/mockData';
import * as api from '../../lib/api';
import { 
  MapPin, 
  Search, 
  ShoppingBag, 
  Heart, 
  Sparkles, 
  Droplets, 
  X, 
  ChevronDown, 
  Compass, 
  Store, 
  Users, 
  Wrench, 
  ArrowRight,
  Radio,
  User as UserIcon
} from 'lucide-react';

export default function Navbar() {
  const {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    currentCity,
    currentSociety,
    setIsLocationModalOpen,
    cartCount,
    cartTotal,
    setIsCartOpen,
    wishlist,
    isWishlistOpen,
    setIsWishlistOpen,
    myGardenPlants,
    setSelectedPlantModal,
    addToCart,
    setShopCatalog,
    user,
    setIsAuthModalOpen,
    setIsProfileModalOpen,
    logoutUser,
  } = useGarden();

  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [localSearchInput, setLocalSearchInput] = useState(searchQuery);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const mobileSearchTriggerRef = useRef(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [inspoMenuOpen, setInspoMenuOpen] = useState(false);
  const accountMenuRef = useRef(null);
  const searchContainerRef = useRef(null);

  // Sync local input with global search
  useEffect(() => {
    setLocalSearchInput(searchQuery);
  }, [searchQuery]);

  // Close the account menu when clicking anywhere else
  useEffect(() => {
    if (!accountMenuOpen) return;
    const handler = (e) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [accountMenuOpen]);

  // Check if any plants need water
  const plantsNeedingWater = myGardenPlants.filter(p => p.lastWateredDaysAgo >= p.waterEveryDays - 1);

  // Quick NL search suggestions
  const searchSuggestions = [
    'monstera',
    'plants for dark bedroom',
    'plants safe for cats & dogs',
    'easy plants for beginners',
    'plants that survive Delhi summer',
    'fragrant flowering balcony plants',
    'seeds for kitchen window',
    'air purifying plants under ₹500',
  ];

  // Instant Matching Live Products — from the real backend
  const [liveResults, setLiveResults] = useState([]);
  useEffect(() => {
    const q = localSearchInput.trim();
    if (!q) { setLiveResults([]); return; }
    let cancelled = false;
    const t = setTimeout(() => {
      api.browsePlants({ search: q, pageSize: 4 })
        .then(res => {
          if (cancelled) return;
          setLiveResults((res.plants || []).map(r => ({
            ...r,
            ...r.attributes,
            gallery: (r.images || []).map(i => i.url).filter(Boolean),
          })));
        })
        .catch(() => setLiveResults([]));
    }, 220);
    return () => { cancelled = true; clearTimeout(t); };
  }, [localSearchInput]);

  // Close search (suggestions + expanded mobile bar) on outside click.
  // The mobile trigger counts as "inside" so toggling it never double-fires.
  useEffect(() => {
    function handleClickOutside(event) {
      const inSearch =
        (searchContainerRef.current && searchContainerRef.current.contains(event.target)) ||
        (mobileSearchTriggerRef.current && mobileSearchTriggerRef.current.contains(event.target));
      if (!inSearch) {
        setIsSearchFocused(false);
        setIsMobileSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    if (localSearchInput.trim()) {
      setSearchQuery(localSearchInput.trim());
      setActiveTab('shop');
      setIsSearchFocused(false);
      setIsMobileSearchOpen(false);
    }
  };

  const handleSuggestionClick = (suggestion) => {
    setLocalSearchInput(suggestion);
    setSearchQuery(suggestion);
    setActiveTab('shop');
    setIsSearchFocused(false);
    setIsMobileSearchOpen(false);
  };

  const handleSelectLiveProduct = (plant) => {
    setSelectedPlantModal(plant);
    setIsSearchFocused(false);
    setIsMobileSearchOpen(false);
  };

  const handleClearSearch = () => {
    setLocalSearchInput('');
    setSearchQuery('');
  };

  return (
    <header style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      height: 'var(--nav-height)',
      background: 'rgba(246, 242, 233, 0.96)',
      backdropFilter: 'blur(14px)',
      borderBottom: '1px solid rgba(24, 58, 42, 0.1)',
      zIndex: 900,
      display: 'flex',
      alignItems: 'center'
    }}>
      <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
        
        {/* Brand Logo & Location */}
        <div className="nav-brand-group" style={{ display: 'flex', alignItems: 'center', gap: '16px', flexShrink: 0 }}>
          <button 
            onClick={() => { setActiveTab('home'); handleClearSearch(); }}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none' }}
          >
            <NivaLogo
              size={38}
              wordSize="1.35rem"
              wordColor="var(--color-forest)"
              tagline="Grow Your World"
              tagColor="var(--color-terracotta)"
              style={{ gap: '10px' }}
            />
          </button>

          {/* Floating Location & Satellite Selector Pill */}
          <button
            onClick={() => setIsLocationModalOpen(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--color-border)',
              padding: '6px 12px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.78rem',
              color: 'var(--color-forest)',
              boxShadow: 'var(--shadow-xs)',
              transition: 'all 0.2s ease',
              cursor: 'pointer'
            }}
            className="hide-on-mobile"
          >
            <Radio size={13} color="var(--color-terracotta)" />
            <div style={{ textAlign: 'left', lineHeight: '1.2' }}>
              <span style={{ fontSize: '0.66rem', color: 'var(--color-charcoal-light)', display: 'block' }}>🛰️ Satellite GPS</span>
              <span style={{ fontWeight: '700', color: 'var(--color-forest)' }}>
                {currentSociety?.name ? currentSociety.name.split(',')[0] : currentCity.name}
              </span>
            </div>
            <ChevronDown size={13} color="var(--color-charcoal-muted)" />
          </button>
        </div>

        {/* =========================================================================
            WIDE, HIGH-PERFORMANCE NATURAL LANGUAGE SEARCH BAR
           ========================================================================= */}
        <div 
          ref={searchContainerRef} 
          style={{ 
            position: 'relative', 
            flex: '1', 
            maxWidth: isSearchFocused ? '620px' : '520px',
            minWidth: '220px',
            transition: 'max-width 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
          }} 
          className={`search-bar-wrapper${isMobileSearchOpen ? ' mobile-search-open' : ''}`}
        >
          <form onSubmit={handleSearchSubmit} style={{ position: 'relative', width: '100%' }}>
            <Search 
              size={17} 
              color="var(--color-forest)" 
              style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} 
            />
            <input
              type="text"
              value={localSearchInput}
              onChange={(e) => setLocalSearchInput(e.target.value)}
              onFocus={() => setIsSearchFocused(true)}
              placeholder="Search 'monstera', 'dark bedroom', 'pet safe', 'balcony seeds'..."
              style={{
                width: '100%',
                padding: '10px 42px 10px 42px',
                borderRadius: 'var(--radius-full)',
                border: `1.5px solid ${isSearchFocused ? 'var(--color-forest)' : 'var(--color-border)'}`,
                background: isSearchFocused ? '#FFFFFF' : 'var(--bg-surface)',
                fontSize: '0.88rem',
                color: 'var(--color-charcoal)',
                outline: 'none',
                boxShadow: isSearchFocused ? '0 4px 18px rgba(24, 58, 42, 0.15)' : 'var(--shadow-xs)',
                transition: 'all 0.2s ease'
              }}
            />

            {localSearchInput ? (
              <button
                type="button"
                onClick={handleClearSearch}
                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', padding: '4px', cursor: 'pointer' }}
                title="Clear search"
              >
                <X size={15} color="var(--color-charcoal-light)" />
              </button>
            ) : (
              <button
                type="submit"
                style={{
                  position: 'absolute',
                  right: '6px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'var(--color-forest)',
                  color: '#FFF',
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.75rem'
                }}
              >
                ↵
              </button>
            )}
          </form>

          {/* =========================================================================
              EXPANDED SEARCH DROPDOWN WITH INSTANT LIVE RESULTS
             ========================================================================= */}
          {isSearchFocused && (
            <div style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              left: 0,
              right: 0,
              background: 'var(--bg-surface)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-xl)',
              border: '1px solid var(--color-border)',
              padding: '16px',
              zIndex: 1000,
              animation: 'scaleUp 180ms ease forwards',
              maxHeight: '420px',
              overflowY: 'auto'
            }}>
              
              {/* If user typed, show live matching products */}
              {liveResults.length > 0 && (
                <div style={{ marginBottom: '14px' }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Sparkles size={13} color="var(--color-terracotta)" /> Matching Plants ({liveResults.length})
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {liveResults.map(plant => (
                      <div
                        key={plant.id}
                        onClick={() => handleSelectLiveProduct(plant)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 10px',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--bg-surface-subtle)',
                          cursor: 'pointer',
                          transition: 'background 0.15s ease'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--color-forest-pale)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'var(--bg-surface-subtle)'}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <img
                            src={plant.image}
                            alt={plant.name}
                            style={{ width: '40px', height: '40px', borderRadius: '6px', objectFit: 'cover' }}
                          />
                          <div>
                            <div style={{ fontWeight: '700', fontSize: '0.86rem', color: 'var(--color-forest)' }}>
                              {plant.name}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)' }}>
                              {plant.size} • {plant.light}
                            </div>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: '800', fontSize: '0.92rem', color: 'var(--color-forest)' }}>
                            ₹{plant.price}
                          </div>
                          <span style={{ fontSize: '0.68rem', color: 'var(--color-terracotta)', fontWeight: '700' }}>
                            View Detail →
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    onClick={() => handleSearchSubmit()}
                    style={{
                      width: '100%',
                      padding: '8px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--color-forest)',
                      color: '#FFF',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      marginTop: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px'
                    }}
                  >
                    View All Results for "{localSearchInput}" in Shop <ArrowRight size={14} />
                  </button>
                </div>
              )}

              {/* Suggestions Section */}
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--color-charcoal-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Search size={12} /> Popular Natural Language Searches
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {searchSuggestions.map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSuggestionClick(item)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 12px',
                        borderRadius: 'var(--radius-full)',
                        fontSize: '0.78rem',
                        color: 'var(--color-forest)',
                        background: 'var(--bg-surface-subtle)',
                        border: '1px solid var(--color-border)',
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'var(--color-forest)';
                        e.currentTarget.style.color = '#FFF';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'var(--bg-surface-subtle)';
                        e.currentTarget.style.color = 'var(--color-forest)';
                      }}
                    >
                      <span>{item}</span>
                    </button>
                  ))}
                </div>
              </div>

            </div>
          )}
        </div>

        {/* Primary Desktop Navigation Links */}
        <nav style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }} className="hide-on-nav-collapse">
          {/* SHOP — Plants / Seeds / Pots (one shopping page, one grid) */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }} className="nav-dropdown">
            <button
              onClick={() => { setMoreMenuOpen(false); setInspoMenuOpen(false); setActiveTab('shop'); }}
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.85rem',
                fontWeight: ['shop', 'seeds'].includes(activeTab) ? '700' : '500',
                color: ['shop', 'seeds'].includes(activeTab) ? 'var(--color-forest)' : 'var(--color-charcoal)',
                background: ['shop', 'seeds'].includes(activeTab) ? 'rgba(24, 58, 42, 0.08)' : 'transparent',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <ShoppingBag size={14} /> Shop <ChevronDown size={13} />
            </button>
            <div className="nav-dropdown-menu" style={{
              display: 'none', position: 'absolute', top: 'calc(100% + 8px)', left: 0,
              minWidth: '150px', background: '#fff', borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)', boxShadow: '0 10px 30px rgba(24,58,42,0.14)',
              padding: '6px', zIndex: 1200,
            }}>
              {[
                { id: 'plants', label: 'Plants', tab: 'shop' },
                { id: 'seeds', label: 'Seeds', tab: 'shop', catalog: 'seeds' },
                { id: 'pots', label: 'Pots', tab: 'shop', catalog: 'pots' },
              ].map(item => (
                <button
                  key={item.id}
                  onClick={() => { setMoreMenuOpen(false); if (item.catalog) setShopCatalog(item.catalog); setActiveTab(item.tab); }}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px',
                    borderRadius: 'var(--radius-sm)', fontSize: '0.85rem', fontWeight: 600,
                    color: 'var(--color-charcoal)', background: 'transparent', border: 'none', cursor: 'pointer',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* INSPO — Vendors / Community / Inspiration (one combined page) */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }} className="nav-dropdown">
            <button
              onClick={() => { setMoreMenuOpen(false); setInspoMenuOpen(false); setActiveTab('community'); }}
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.85rem',
                fontWeight: ['community', 'vendors', 'vendor-store', 'inspo'].includes(activeTab) ? '700' : '500',
                color: ['community', 'vendors', 'vendor-store', 'inspo'].includes(activeTab) ? 'var(--color-forest)' : 'var(--color-charcoal)',
                background: ['community', 'vendors', 'vendor-store', 'inspo'].includes(activeTab) ? 'rgba(24, 58, 42, 0.08)' : 'transparent',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              Inspo <ChevronDown size={13} />
            </button>
            <div className="nav-dropdown-menu" style={{
              display: 'none', position: 'absolute', top: 'calc(100% + 8px)', left: 0,
              minWidth: '160px', background: '#fff', borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)', boxShadow: '0 10px 30px rgba(24,58,42,0.14)',
              padding: '6px', zIndex: 1200,
            }}>
              {[
                { id: 'vendors', label: 'Vendors', tab: 'vendors' },
                { id: 'community', label: 'Community', tab: 'community', sub: 'feed' },
                { id: 'inspiration', label: 'Inspiration', tab: 'community', sub: 'inspiration' },
              ].map(item => (
                <button
                  key={item.id}
                  onClick={() => { setMoreMenuOpen(false); setInspoMenuOpen(false); setActiveTab(item.tab); }}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px',
                    borderRadius: 'var(--radius-sm)', fontSize: '0.85rem', fontWeight: 600,
                    color: 'var(--color-charcoal)', background: 'transparent', border: 'none', cursor: 'pointer',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* "Sell" is the vendor-portal entry point. A customer account must
              not see it; a signed-out visitor or an existing vendor still can
              (self-onboarding remains the only way to become a vendor). */}
          {user?.role !== 'customer' && (
            <button
              onClick={() => setActiveTab('vendor-portal')}
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.85rem',
                fontWeight: activeTab === 'vendor-portal' ? '700' : '500',
                color: activeTab === 'vendor-portal' ? 'var(--color-forest)' : 'var(--color-charcoal)',
                background: activeTab === 'vendor-portal' ? 'rgba(24, 58, 42, 0.08)' : 'transparent',
              }}
            >
              Sell
            </button>
          )}

          {/* Signature Builder CTA */}
          <button
            onClick={() => setActiveTab('builder')}
            style={{
              padding: '7px 13px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.84rem',
              fontWeight: '700',
              color: '#FFFFFF',
              background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-light) 100%)',
              boxShadow: '0 3px 10px rgba(24, 58, 42, 0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              margin: '0 2px',
              transition: 'all 0.2s ease',
              border: activeTab === 'builder' ? '2px solid var(--color-terracotta)' : 'none'
            }}
          >
            <Sparkles size={13} color="#D4A373" /> Build
          </button>

          {/* GARDEN — My Garden / Services */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }} className="nav-dropdown">
            <button
              onClick={() => { setMoreMenuOpen(false); setInspoMenuOpen(false); setActiveTab('my-garden'); }}
              style={{
                position: 'relative',
                padding: '8px 11px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.85rem',
                fontWeight: ['my-garden', 'services'].includes(activeTab) ? '700' : '600',
                color: ['my-garden', 'services'].includes(activeTab) ? 'var(--color-forest)' : 'var(--color-forest-dark)',
                background: ['my-garden', 'services'].includes(activeTab) ? 'var(--color-sage-light)' : 'rgba(169, 184, 159, 0.25)',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <Droplets size={13} color="var(--color-forest)" /> Garden <ChevronDown size={13} />
              {plantsNeedingWater.length > 0 && (
                <span style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: 'var(--color-terracotta)',
                  position: 'absolute',
                  top: '4px',
                  right: '4px'
                }} />
              )}
            </button>
            <div className="nav-dropdown-menu" style={{
              display: 'none', position: 'absolute', top: 'calc(100% + 8px)', left: 0,
              minWidth: '150px', background: '#fff', borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)', boxShadow: '0 10px 30px rgba(24,58,42,0.14)',
              padding: '6px', zIndex: 1200,
            }}>
              {[
                { id: 'garden', label: 'Garden', tab: 'my-garden' },
                { id: 'services', label: 'Services', tab: 'services' },
              ].map(item => (
                <button
                  key={item.id}
                  onClick={() => { setMoreMenuOpen(false); setInspoMenuOpen(false); setActiveTab(item.tab); }}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px',
                    borderRadius: 'var(--radius-sm)', fontSize: '0.85rem', fontWeight: 600,
                    color: 'var(--color-charcoal)', background: 'transparent', border: 'none', cursor: 'pointer',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </nav>

        {/* Action Icons (Account, Wishlist, Cart) */}
        <div className="nav-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {/* Account Trigger */}
          {(() => {
            const initial = (user?.fullName || user?.email || '?').trim().charAt(0).toUpperCase();
            const menuItems = [
              ...(user
                ? [
                    { label: 'My Profile', onClick: () => { setAccountMenuOpen(false); setIsProfileModalOpen(true); } },
                    { label: 'My Orders', onClick: () => { setAccountMenuOpen(false); setActiveTab('orders'); } },
                    { label: 'Log Out', onClick: () => { setAccountMenuOpen(false); logoutUser(); } },
                  ]
                : [
                    { label: 'Log In / Sign Up', onClick: () => { setAccountMenuOpen(false); setIsAuthModalOpen(true); } },
                  ]),
              ...(user?.role === 'vendor' ? [{ label: 'Vendor Portal', onClick: () => { setAccountMenuOpen(false); setActiveTab('vendor-portal'); } }] : []),
              ...(user?.role === 'admin' ? [{ label: 'Admin Dashboard', onClick: () => { setAccountMenuOpen(false); setActiveTab('admin'); } }] : []),
            ];
            return (
              <div style={{ position: 'relative' }} ref={accountMenuRef}>
                <button
                  onClick={() => setAccountMenuOpen(o => !o)}
                  title={user ? user.email : 'Log in / Sign up'}
                  style={{
                    width: '38px', height: '38px', borderRadius: 'var(--radius-full)',
                    background: user ? 'var(--color-forest)' : 'var(--bg-surface)',
                    border: user ? '1.5px solid var(--color-forest)' : '1px solid var(--color-border)',
                    color: user ? '#fff' : 'var(--color-charcoal)',
                    fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', transition: 'all 0.2s ease',
                  }}
                >
                  {user ? initial : <UserIcon size={17} />}
                </button>
                {accountMenuOpen && (
                  <div style={{
                    position: 'absolute', right: 0, top: 46, zIndex: 60, minWidth: 190,
                    background: '#fff', border: '1px solid var(--color-border)', borderRadius: 12,
                    boxShadow: '0 10px 30px rgba(0,0,0,0.14)', overflow: 'hidden', padding: 6,
                  }}>
                    {user && (
                      <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--color-border)', fontSize: 12.5, color: '#64766b' }}>
                        <div style={{ fontWeight: 700, color: '#1d2b22', fontSize: 13.5 }}>{user.fullName || user.email}</div>
                        {user.fullName && <div>{user.email}</div>}
                        <div style={{ marginTop: 2, textTransform: 'capitalize' }}>role: {user.role}</div>
      </div>
                    )}
                    {menuItems.map(mi => (
                      <button
                        key={mi.label}
                        onClick={mi.onClick}
                        style={{
                          display: 'block', width: '100%', textAlign: 'left', padding: '9px 10px',
                          background: 'none', border: 'none', fontSize: 13.5, fontWeight: 600,
                          color: '#1d2b22', borderRadius: 8, cursor: 'pointer',
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#f2f7f3'}
                        onMouseLeave={e => e.currentTarget.style.background = 'none'}
                      >
                        {mi.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Mobile Search Trigger */}
          <button
            ref={mobileSearchTriggerRef}
            onClick={() => setIsMobileSearchOpen(o => !o)}
            className="mobile-search-trigger"
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              width: '38px',
              height: '38px',
              borderRadius: 'var(--radius-full)',
              background: isMobileSearchOpen ? 'var(--color-terracotta-pale)' : 'var(--bg-surface)',
              border: isMobileSearchOpen ? '1.5px solid var(--color-terracotta)' : '1px solid var(--color-border)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
            title="Search"
          >
            <Search size={17} color="var(--color-charcoal)" />
          </button>

          {/* Wishlist Trigger */}
          <button
            onClick={() => setIsWishlistOpen(true)}
            style={{
              position: 'relative',
              width: '38px',
              height: '38px',
              borderRadius: 'var(--radius-full)',
              background: isWishlistOpen ? 'var(--color-terracotta-pale)' : 'var(--bg-surface)',
              border: isWishlistOpen ? '1.5px solid var(--color-terracotta)' : '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.2s ease',
              boxShadow: isWishlistOpen ? '0 2px 10px rgba(155, 94, 60, 0.2)' : 'none'
            }}
            title={wishlist.length > 0 ? `Saved Wishlist (${wishlist.length})` : 'Saved Wishlist'}
          >
            <Heart 
              size={17} 
              color={isWishlistOpen ? 'var(--color-terracotta)' : 'var(--color-charcoal)'} 
              fill={isWishlistOpen ? 'var(--color-terracotta)' : 'none'} 
            />
            {wishlist.length > 0 && (
              <span style={{
                position: 'absolute',
                top: '-4px',
                right: '-4px',
                background: 'var(--color-terracotta)',
                color: '#FFF',
                fontSize: '0.62rem',
                fontWeight: '700',
                width: '17px',
                height: '17px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                {wishlist.length}
              </span>
            )}
          </button>

          {/* Cart Trigger */}
          <button
            onClick={() => setIsCartOpen(true)}
            className="nav-cart-btn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 14px',
              borderRadius: 'var(--radius-full)',
              flexShrink: 0,
              background: 'var(--color-forest)',
              color: 'var(--bg-primary)',
              fontWeight: '600',
              fontSize: '0.85rem',
              boxShadow: '0 3px 10px rgba(24, 58, 42, 0.2)',
              transition: 'all 0.2s ease'
            }}
          >
            <div style={{ position: 'relative' }}>
              <ShoppingBag size={17} color="var(--bg-primary)" />
              {cartCount > 0 && (
                <span style={{
                  position: 'absolute',
                  top: '-7px',
                  right: '-8px',
                  background: 'var(--color-terracotta)',
                  color: '#FFF',
                  fontSize: '0.62rem',
                  fontWeight: '800',
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  {cartCount}
                </span>
              )}
            </div>
            <span className="hide-on-mobile">₹{cartTotal.toLocaleString('en-IN')}</span>
          </button>
        </div>

      </div>

      {/* Responsive Breakpoints Helper */}
      <style>{`
        @media (max-width: 1100px) {
          .hide-on-nav-collapse { display: none !important; }
        }
        .mobile-search-trigger { display: none; }
        @media (max-width: 640px) {
          .hide-on-mobile { display: none !important; }
          .nav-brand-tagline { display: none !important; }
          .mobile-search-trigger { display: flex !important; }
          header .container { gap: 8px !important; padding-left: 12px !important; padding-right: 12px !important; }
          .nav-cart-btn { padding: 8px 10px !important; }
          .nav-brand-group { gap: 6px !important; }
          .nav-actions { gap: 6px !important; }
          .nav-brand-name { font-size: 1.25rem !important; }
          /* Search collapses into an expandable full-width bar below the header */
          .search-bar-wrapper {
            display: none;
            position: absolute !important;
            top: 100%;
            left: 10px;
            right: 10px;
            flex: none;
            max-width: 100% !important;
            min-width: 0 !important;
            padding: 10px;
            background: rgba(246, 242, 233, 0.98);
            border: 1px solid var(--color-border);
            border-top: none;
            border-radius: 0 0 16px 16px;
            box-shadow: 0 14px 28px rgba(24, 58, 42, 0.16);
          }
          .search-bar-wrapper.mobile-search-open { display: block; }
        }

        /* Shop / Inspo / Garden dropdowns: open on hover (desktop), keep
           click-to-navigate on the label itself. Click fallback via focus. */
        @media (min-width: 861px) {
          .nav-dropdown:hover .nav-dropdown-menu,
          .nav-dropdown:focus-within .nav-dropdown-menu {
            display: block !important;
          }
        }
      `}</style>
    </header>
  );
}

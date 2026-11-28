// ============================================================
// VENDOR MARKETPLACE DATA
// Models the "NIVA is a marketplace of local plant vendors"
// principle: every plant listing belongs to a vendor, and the
// same plant can be sold by multiple vendors at different prices.
// ============================================================

export const VENDORS_DATA = [
  {
    id: 'green-leaf-nursery',
    slug: 'green-leaf-nursery',
    businessName: 'Green Leaf Nursery',
    ownerName: 'Suresh Chandran',
    tagline: 'Sector 93\'s oldest indoor plant nursery, since 2011.',
    description: 'Green Leaf Nursery has been supplying healthy, acclimatised indoor and balcony plants to Noida households for over a decade. We personally source every plant and quarantine new stock for 2 weeks before it reaches our shelves.',
    rating: 4.6,
    reviewsCount: 312,
    distanceKm: 1.2,
    address: 'Shop 4, Sector 93 Market',
    area: 'Sector 93',
    city: 'Noida',
    pincode: '201304',
    latitude: 28.5610,
    longitude: 77.3730,
    openingHours: '9:00 AM – 8:00 PM',
    isOpenNow: true,
    phone: '+91 98180 11234',
    whatsapp: '+91 98180 11234',
    verified: true,
    deliveryAvailable: true,
    pickupAvailable: true,
    coverImage: 'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=1200&q=80',
    logoImage: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=200&q=80',
    tags: ['Indoor Specialist', 'Since 2011', 'Delivery + Pickup'],
  },
  {
    id: 'urban-plants-co',
    slug: 'urban-plants-co',
    businessName: 'Urban Plants Co.',
    ownerName: 'Meher Bansal',
    tagline: 'Curated, Instagram-worthy plants for apartment living.',
    description: 'A younger, design-first plant store focused on statement indoor greens and matching ceramic pots. Popular with first-time plant parents for our beginner care guides included with every order.',
    rating: 4.8,
    reviewsCount: 189,
    distanceKm: 2.4,
    address: 'B-12, Sector 137 Main Road',
    area: 'Sector 137',
    city: 'Noida',
    pincode: '201305',
    latitude: 28.4820,
    longitude: 77.3610,
    openingHours: '10:00 AM – 7:30 PM',
    isOpenNow: true,
    phone: '+91 99992 45671',
    whatsapp: '+91 99992 45671',
    verified: true,
    deliveryAvailable: true,
    pickupAvailable: false,
    coverImage: 'https://images.unsplash.com/photo-1545165375-1b744b9ed444?auto=format&fit=crop&w=1200&q=80',
    logoImage: 'https://images.unsplash.com/photo-1509587584298-0f3b3a3a1797?auto=format&fit=crop&w=200&q=80',
    tags: ['Design-First', 'Beginner Friendly', 'Delivery Only'],
  },
  {
    id: 'garden-house',
    slug: 'garden-house',
    businessName: 'Garden House',
    ownerName: 'Ranbir & Simran Gill',
    tagline: 'Noida\'s largest outdoor & balcony plant collection.',
    description: 'A sprawling 3-acre nursery on the outskirts of the city carrying everything from flowering shrubs to full-grown palms. We also run a small in-house gardening crew for installation and repotting.',
    rating: 4.4,
    reviewsCount: 501,
    distanceKm: 3.1,
    address: 'Plot 7, GT Road Nursery Belt',
    area: 'Chhalera',
    city: 'Noida',
    pincode: '201308',
    latitude: 28.4750,
    longitude: 77.4020,
    openingHours: '8:00 AM – 9:00 PM',
    isOpenNow: true,
    phone: '+91 98111 22389',
    whatsapp: '+91 98111 22389',
    verified: true,
    deliveryAvailable: true,
    pickupAvailable: true,
    coverImage: 'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=1200&q=80',
    logoImage: 'https://images.unsplash.com/photo-1519336056116-bc0f1771dec8?auto=format&fit=crop&w=200&q=80',
    tags: ['Large Nursery', 'Outdoor Specialist', 'Installation Crew'],
  },
  {
    id: 'the-potting-shed',
    slug: 'the-potting-shed',
    businessName: 'The Potting Shed',
    ownerName: 'Aditi Rao',
    tagline: 'Small-batch, rare and unusual houseplants.',
    description: 'A boutique home-based nursery specialising in rare aroids, variegated plants and collector pieces. Limited stock — most plants sell within days of being listed.',
    rating: 4.9,
    reviewsCount: 76,
    distanceKm: 4.6,
    address: 'House 21, Sector 50',
    area: 'Sector 50',
    city: 'Noida',
    pincode: '201301',
    latitude: 28.5730,
    longitude: 77.3550,
    openingHours: 'By appointment, 11 AM – 6 PM',
    isOpenNow: false,
    phone: '+91 97170 88452',
    whatsapp: '+91 97170 88452',
    verified: false,
    deliveryAvailable: true,
    pickupAvailable: true,
    coverImage: 'https://images.unsplash.com/photo-1463320726281-696a485928c7?auto=format&fit=crop&w=1200&q=80',
    logoImage: 'https://images.unsplash.com/photo-1463154545680-d59320fd685d?auto=format&fit=crop&w=200&q=80',
    tags: ['Rare Plants', 'Boutique', 'Appointment Only'],
  },
];

// ============================================================
// VENDOR_LISTINGS
// Links a plant (by id, from PLANTS_DATA) to the vendor selling
// it, along with the vendor's own price/availability. The same
// plantId can appear against multiple vendors, which is what
// enables "compare sellers for this plant" in the UI.
// ============================================================

export const VENDOR_LISTINGS = [
  // Green Leaf Nursery
  { vendorId: 'green-leaf-nursery', plantId: 'monstera-deliciosa', price: 899, availability: 'In Stock', quantity: 14 },
  { vendorId: 'green-leaf-nursery', plantId: 'snake-plant-laurentii', price: 399, availability: 'In Stock', quantity: 40 },
  { vendorId: 'green-leaf-nursery', plantId: 'peace-lily-sensai', price: 599, availability: 'In Stock', quantity: 22 },
  { vendorId: 'green-leaf-nursery', plantId: 'money-plant-golden', price: 199, availability: 'In Stock', quantity: 60 },
  { vendorId: 'green-leaf-nursery', plantId: 'zz-plant-emerald', price: 649, availability: 'Low Stock', quantity: 3 },

  // Urban Plants Co.
  { vendorId: 'urban-plants-co', plantId: 'monstera-deliciosa', price: 799, availability: 'In Stock', quantity: 8 },
  { vendorId: 'urban-plants-co', plantId: 'fiddle-leaf-fig', price: 1199, availability: 'In Stock', quantity: 6 },
  { vendorId: 'urban-plants-co', plantId: 'calathea-medallion', price: 749, availability: 'In Stock', quantity: 11 },
  { vendorId: 'urban-plants-co', plantId: 'spider-plant-variegated', price: 349, availability: 'In Stock', quantity: 18 },
  { vendorId: 'urban-plants-co', plantId: 'rubber-plant-burgundy', price: 899, availability: 'Out of Stock', quantity: 0 },

  // Garden House
  { vendorId: 'garden-house', plantId: 'monstera-deliciosa', price: 950, availability: 'In Stock', quantity: 30 },
  { vendorId: 'garden-house', plantId: 'areca-palm', price: 599, availability: 'In Stock', quantity: 25 },
  { vendorId: 'garden-house', plantId: 'mogra-jasmine', price: 449, availability: 'In Stock', quantity: 34 },
  { vendorId: 'garden-house', plantId: 'holy-tulsi-krishna', price: 149, availability: 'In Stock', quantity: 80 },
  { vendorId: 'garden-house', plantId: 'rubber-plant-burgundy', price: 849, availability: 'In Stock', quantity: 12 },

  // The Potting Shed
  { vendorId: 'the-potting-shed', plantId: 'calathea-medallion', price: 899, availability: 'Low Stock', quantity: 2 },
  { vendorId: 'the-potting-shed', plantId: 'zz-plant-emerald', price: 799, availability: 'In Stock', quantity: 5 },
  { vendorId: 'the-potting-shed', plantId: 'fiddle-leaf-fig', price: 1399, availability: 'In Stock', quantity: 3 },
];

// Helper: all listings for a given vendor, joined with plant data
export function getVendorListings(vendorId, plantsData) {
  return VENDOR_LISTINGS
    .filter(l => l.vendorId === vendorId)
    .map(l => {
      const plant = plantsData.find(p => p.id === l.plantId);
      if (!plant) return null;
      return { ...plant, ...l, id: plant.id, vendorPrice: l.price };
    })
    .filter(Boolean);
}

// Helper: every vendor selling a given plant, sorted by price
export function getVendorsForPlant(plantId, vendorsData = VENDORS_DATA) {
  return VENDOR_LISTINGS
    .filter(l => l.plantId === plantId)
    .map(l => {
      const vendor = vendorsData.find(v => v.id === l.vendorId);
      if (!vendor) return null;
      return { ...vendor, listingPrice: l.price, availability: l.availability, quantity: l.quantity };
    })
    .filter(Boolean)
    .sort((a, b) => a.listingPrice - b.listingPrice);
}

// ============================================================
// Vendor catalog helpers (seeded data + localStorage prototypes)
// ============================================================
// Prototype-era vendor helpers kept for the seed scripts and the profile /
// listing prototype paths. Authentication is NOT here: the real vendor portal
// signs in through lib/vendorsApi.js against the API. The old in-browser
// credential list, its demo passwords and the login/registration functions
// that consumed it were removed — nothing imported them and they kept a
// published password in the source tree.

const LS_DYNAMIC_VENDORS = 'urvana_vendor_dynamic_accounts';
const LS_DYNAMIC_LISTINGS = 'urvana_vendor_dynamic_listings';
const LS_VENDOR_OVERRIDES = 'urvana_vendor_profile_overrides';

function readLS(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function writeLS(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    // localStorage unavailable (private mode, etc.) — fail silently
  }
}

export function getAllVendors() {
  const dynamic = readLS(LS_DYNAMIC_VENDORS, []);
  const overrides = readLS(LS_VENDOR_OVERRIDES, {});
  return [...VENDORS_DATA, ...dynamic].map(v => ({ ...v, ...(overrides[v.id] || {}) }));
}

export function getVendorById(vendorId) {
  return getAllVendors().find(v => v.id === vendorId) || null;
}

export function updateVendorProfile(vendorId, updates) {
  const overrides = readLS(LS_VENDOR_OVERRIDES, {});
  overrides[vendorId] = { ...(overrides[vendorId] || {}), ...updates };
  writeLS(LS_VENDOR_OVERRIDES, overrides);
  return getVendorById(vendorId);
}

// --- Vendor plant management (CRUD) ---
// Vendor-added plants are stored as full, self-contained listing
// records (they don't need to exist in the shared PLANTS_DATA
// catalog — a vendor can list something totally new).

function getDynamicListings() {
  return readLS(LS_DYNAMIC_LISTINGS, []);
}
function saveDynamicListings(listings) {
  writeLS(LS_DYNAMIC_LISTINGS, listings);
}

export function getVendorOwnListings(vendorId, plantsData) {
  const staticForVendor = getVendorListings(vendorId, plantsData); // seeded catalog listings
  const dynamicForVendor = getDynamicListings()
    .filter(l => l.vendorId === vendorId)
    .map(l => ({ ...l, vendorPrice: l.price, isCustom: true }));
  return [...staticForVendor, ...dynamicForVendor];
}

export function addVendorPlant(vendorId, plant) {
  const listings = getDynamicListings();
  const newListing = {
    id: `vp-${Date.now().toString(36)}`,
    vendorId,
    plantId: null,
    name: plant.name,
    category: plant.category || 'Indoor Plants',
    description: plant.description || '',
    price: Number(plant.price) || 0,
    availability: plant.availability || 'In Stock',
    quantity: Number(plant.quantity) || 0,
    image: plant.image || 'https://images.unsplash.com/photo-1463320726281-696a485928c7?auto=format&fit=crop&w=600&q=80',
    light: plant.light || 'Bright Indirect Light',
    watering: plant.watering || 'Weekly',
    difficulty: plant.difficulty || 'Easy',
    size: plant.size || 'Medium',
    rating: 0,
    reviewsCount: 0,
    createdAt: Date.now(),
  };
  saveDynamicListings([...listings, newListing]);
  return newListing;
}

export function updateVendorPlant(listingId, updates) {
  const listings = getDynamicListings();
  const updated = listings.map(l => (l.id === listingId ? { ...l, ...updates } : l));
  saveDynamicListings(updated);
  return updated.find(l => l.id === listingId);
}

export function deleteVendorPlant(listingId) {
  const listings = getDynamicListings();
  saveDynamicListings(listings.filter(l => l.id !== listingId));
}

// --- Dashboard stats (illustrative — derived deterministically
// from the vendor id so numbers are stable across reloads rather
// than randomised each render) ---

function seededNumber(seedStr, min, max) {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return min + (hash % (max - min + 1));
}

export function getVendorDashboardStats(vendorId, plantsData) {
  const listings = getVendorOwnListings(vendorId, plantsData);
  const activeCount = listings.filter(l => l.availability === 'In Stock' || l.availability === 'Low Stock').length;
  const outOfStockCount = listings.filter(l => l.availability === 'Out of Stock').length;

  return {
    storeViews: seededNumber(vendorId + 'views', 120, 2400),
    productViews: seededNumber(vendorId + 'pviews', 300, 6000),
    enquiries: seededNumber(vendorId + 'enq', 4, 60),
    ordersRequested: seededNumber(vendorId + 'ord', 2, 40),
    activePlants: activeCount,
    outOfStockPlants: outOfStockCount,
    totalPlants: listings.length,
  };
}

export const QUICK_DISCOVERY_CATEGORIES = [
  {
    id: 'indoor',
    title: 'Indoor Plants',
    subtitle: 'Thriving in living rooms & bedrooms',
    count: '34 varieties',
    image: 'https://images.unsplash.com/photo-1545241047-6083a3684587?auto=format&fit=crop&w=800&q=80',
    tag: 'Low Maintenance',
  },
  {
    id: 'balcony',
    title: 'Balcony Plants',
    subtitle: 'Sun-loving beauties for apartment balconies',
    count: '42 varieties',
    image: 'https://images.unsplash.com/photo-1592150621744-aca64f48394a?auto=format&fit=crop&w=800&q=80',
    tag: 'Bestseller',
  },
  {
    id: 'flowering',
    title: 'Flowering Plants',
    subtitle: 'Hibiscus, Mogra, Bougainvillea & fragrant blooms',
    count: '28 varieties',
    image: 'https://images.unsplash.com/photo-1508615039623-a25605d2b022?auto=format&fit=crop&w=800&q=80',
    tag: 'Fragrant',
  },
  {
    id: 'low-light',
    title: 'Low Light Plants',
    subtitle: 'Survives moody corners & North-facing flats',
    count: '19 varieties',
    image: 'https://images.unsplash.com/photo-1614594975525-e45190c55d0b?auto=format&fit=crop&w=800&q=80',
    tag: 'Hard to Kill',
  },
  {
    id: 'pet-friendly',
    title: 'Pet Friendly',
    subtitle: '100% non-toxic for cats & dogs',
    count: '22 varieties',
    image: 'https://images.unsplash.com/photo-1584589167171-541ce45f1eea?auto=format&fit=crop&w=800&q=80',
    tag: 'Safe',
  },
  {
    id: 'air-purifying',
    title: 'Air Purifying',
    subtitle: 'NASA recommended natural air filters for Delhi smog',
    count: '26 varieties',
    image: 'https://images.unsplash.com/photo-1509423350716-97f9360b4e09?auto=format&fit=crop&w=800&q=80',
    tag: 'Clean Air',
  },
  {
    id: 'herbs-seeds',
    title: 'Herbs & Seeds',
    subtitle: 'Fresh Tulsi, Basil, Coriander & kitchen greens',
    count: '38 seed packs',
    image: 'https://images.unsplash.com/photo-1598880940371-c756e015fea1?auto=format&fit=crop&w=800&q=80',
    tag: 'Grow Your Food',
  },
  {
    id: 'rare',
    title: 'Rare & Collector Plants',
    subtitle: 'Variegated Monsteras, Philodendrons & Exotics',
    count: '15 limited',
    image: 'https://images.unsplash.com/photo-1617173944883-6ffbd35d584d?auto=format&fit=crop&w=800&q=80',
    tag: 'Collector',
  },
  {
    id: 'beginner',
    title: 'Beginner Friendly',
    subtitle: 'Practically unkillable starter kits',
    count: '30 varieties',
    image: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=800&q=80',
    tag: 'Zero Stress',
  },
];

export const BUILDER_STEPS = {
  spaces: [
    { id: 'balcony', name: 'Balcony', icon: 'SunMedium', desc: 'Standard 4x8 or 6x10 apartment balcony' },
    { id: 'bedroom', name: 'Bedroom', icon: 'BedDouble', desc: 'Bedside tables & sunlit dresser corners' },
    { id: 'living-room', name: 'Living Room', icon: 'Sofa', desc: 'Floor statement plants & TV consoles' },
    { id: 'kitchen', name: 'Kitchen & Windowsill', icon: 'Utensils', desc: 'Herbs, microgreens & compact pots' },
    { id: 'window', name: 'Window Grille', icon: 'Maximize2', desc: 'Hanging pots & trailing creepers' },
    { id: 'terrace', name: 'Terrace / Penthouse', icon: 'Building2', desc: 'Open sky, full sun & large planters' },
    { id: 'office', name: 'Home Office / Desk', icon: 'Laptop', desc: 'Compact air purifiers & desktop greens' },
  ],
  sunlight: [
    { id: 'very-low', name: 'Very Low', hours: '0 hrs direct, deep room', desc: 'Only fluorescent or distant ambient light' },
    { id: 'low', name: 'Low', hours: '1-2 hrs gentle light', desc: 'North-facing rooms or shaded courtyards' },
    { id: 'medium', name: 'Medium', hours: '3-4 hrs indirect light', desc: 'Bright room near a sheer curtain window' },
    { id: 'bright', name: 'Bright Indirect', hours: '5-6 hrs bright light', desc: 'East/West balcony with glorious morning glow' },
    { id: 'direct-sun', name: 'Direct Sun', hours: '6+ hrs harsh sunlight', desc: 'South-facing open balcony or open terrace' },
  ],
  spaceSizes: [
    { id: 'tiny', name: 'Tiny (< 15 sq.ft)', desc: 'Fits 2–4 compact pots or hanging planters' },
    { id: 'small', name: 'Small (15–40 sq.ft)', desc: 'Fits 5–8 plants, 1 stand, 2 floor planters' },
    { id: 'medium', name: 'Medium (40–80 sq.ft)', desc: 'Fits 8–15 plants, multi-tier stands, seating' },
    { id: 'large', name: 'Large (80+ sq.ft)', desc: 'Fits 15+ plants, large trees, vertical trellis' },
  ],
  timeCommitments: [
    { id: 'almost-none', name: 'Almost None', desc: '5 mins/week • Water once every 10-14 days' },
    { id: 'a-little', name: 'A Little', desc: '15-20 mins/week • Happy to water every 3-4 days' },
    { id: 'love-gardening', name: 'I Love Gardening', desc: 'Daily ritual • Pruning, misting, propagating' },
  ],
  styles: [
    { id: 'minimal', name: 'Minimalist Zen', color: '#EBF0E8', desc: 'Clean terracotta, sculptural snake plants & peace lilies' },
    { id: 'tropical', name: 'Lush Tropical', color: '#E4ECE7', desc: 'Broad-leaved Monsteras, Palms & trailing Golden Pothos' },
    { id: 'jungle', name: 'Urban Jungle', color: '#DCE8DF', desc: 'Dense layered green canopy covering walls & railing' },
    { id: 'colourful', name: 'Vibrant Floral', color: '#FBE8E0', desc: 'Fragrant Mogra, Bougainvillea, Hibiscus & Coleus' },
    { id: 'zen', name: 'Japanese Bonsai & Zen', color: '#EDE8E0', desc: 'Bonsai Ficus, Bamboo Palm, river pebbles & clean pots' },
    { id: 'cottage', name: 'Rustic Cottage Herbary', color: '#F7EDE7', desc: 'Terracotta pots with Basil, Mint, Rosemary & Marigold' },
    { id: 'modern', name: 'Architectural Modern', color: '#F0F0F0', desc: 'Monochrome fluted pots with Fiddle Leaf Fig & ZZ plant' },
  ],
  budgets: [
    { id: 'under-1000', label: 'Under ₹1,000', range: [500, 1000], desc: 'Starter pack of 2-3 hardy plants in basic nursery pots' },
    { id: '1000-3000', label: '₹1,000 – ₹3,000', range: [1000, 3000], desc: '4-6 curated plants + premium pots + organic potting mix' },
    { id: '3000-5000', label: '₹3,000 – ₹5,000', range: [3000, 5000], desc: 'Complete garden bundle with stand, ceramic pots & soil' },
    { id: '5000-plus', label: '₹5,000+', range: [5000, 12000], desc: 'Luxury terrace/balcony makeover with installation service' },
  ],
};

export const SOCIETIES_MOCK = [
  { 
    id: 'ats-village', 
    name: 'ATS Village, Sector 93A', 
    city: 'Noida', 
    members: 247, 
    posts: 1204, 
    events: 3, 
    distance: 'Within Society',
    coords: '28.5355° N, 77.3910° E',
    satelliteNode: 'Noida Expressway Corridor (ISRO NavIC-3A)'
  },
  { 
    id: 'dlf-phase5', 
    name: 'DLF Phase 5 Green Circle', 
    city: 'Gurugram', 
    members: 412, 
    posts: 2890, 
    events: 5, 
    distance: '18 km away',
    coords: '28.4595° N, 77.0266° E',
    satelliteNode: 'Golf Course Road Hub (GPS Lock)'
  },
  { 
    id: 'prestige-shantiniketan', 
    name: 'Prestige Shantiniketan Plant Lovers', 
    city: 'Bengaluru', 
    members: 630, 
    posts: 4100, 
    events: 8, 
    distance: 'Bengaluru',
    coords: '12.9863° N, 77.7337° E',
    satelliteNode: 'Whitefield Tech Satellite Zone'
  },
  { 
    id: 'lodha-park', 
    name: 'Lodha Park Green Tribe', 
    city: 'Mumbai', 
    members: 310, 
    posts: 1840, 
    events: 2, 
    distance: 'Mumbai',
    coords: '18.9986° N, 72.8258° E',
    satelliteNode: 'Worli-Lower Parel Coastal Node'
  },
  { 
    id: 'gulshan-vivante', 
    name: 'Gulshan Vivante Sector 137', 
    city: 'Noida', 
    members: 189, 
    posts: 890, 
    events: 2, 
    distance: '3.2 km away',
    coords: '28.5033° N, 77.4089° E',
    satelliteNode: 'Aqua Line Satellite Metro Node'
  },
  { 
    id: 'gaur-city', 
    name: 'Gaur City 1 & 2 Green Council', 
    city: 'Greater Noida West', 
    members: 520, 
    posts: 2150, 
    events: 4, 
    distance: '9.4 km away',
    coords: '28.5982° N, 77.4339° E',
    satelliteNode: 'Greater Noida West Satellite Hub'
  },
];

export const SATELLITE_HUBS_MOCK = [
  { id: 'sat-noida-exp', name: 'Noida Expressway & Sector 93A', lat: 28.5355, lng: 77.3910, range: '4.2 km radius', satellites: '11 Satellites Lock' },
  { id: 'sat-gr-noida', name: 'Greater Noida West (Noida Ext.)', lat: 28.5982, lng: 77.4339, range: '6.0 km radius', satellites: '9 Satellites Lock' },
  { id: 'sat-gurugram-cyber', name: 'Gurugram Cyber City & Golf Course', lat: 28.4595, lng: 77.0266, range: '5.5 km radius', satellites: '12 Satellites Lock' },
  { id: 'sat-dwarka-exp', name: 'Dwarka Expressway Corridor', lat: 28.5121, lng: 77.0012, range: '7.1 km radius', satellites: '8 Satellites Lock' },
  { id: 'sat-indirapuram', name: 'Indirapuram & Vaishali (Ghaziabad)', lat: 28.6432, lng: 77.3712, range: '4.8 km radius', satellites: '10 Satellites Lock' },
  { id: 'sat-whitefield', name: 'Whitefield & Sarjapur (Bengaluru)', lat: 12.9863, lng: 77.7337, range: '8.0 km radius', satellites: '14 Satellites Lock' },
  { id: 'sat-powai-thane', name: 'Powai, Hiranandani & Thane Central', lat: 19.1176, lng: 72.9060, range: '6.5 km radius', satellites: '10 Satellites Lock' },
];

export const CITIES_MOCK = [
  { id: 'noida', name: 'Noida 201301', defaultSociety: 'ATS Village, Sector 93A', state: 'Delhi NCR', coords: '28.5355° N, 77.3910° E' },
  { id: 'gurugram', name: 'Gurugram 122002', defaultSociety: 'DLF Phase 5 Green Circle', state: 'Delhi NCR', coords: '28.4595° N, 77.0266° E' },
  { id: 'delhi', name: 'South Delhi 110017', defaultSociety: 'Vasant Vihar Green Guild', state: 'Delhi', coords: '28.5562° N, 77.1570° E' },
  { id: 'bengaluru', name: 'Bengaluru 560066', defaultSociety: 'Prestige Shantiniketan Plant Lovers', state: 'Karnataka', coords: '12.9863° N, 77.7337° E' },
  { id: 'mumbai', name: 'Mumbai 400013', defaultSociety: 'Lodha Park Green Tribe', state: 'Maharashtra', coords: '18.9986° N, 72.8258° E' },
  { id: 'greater-noida', name: 'Greater Noida West 201306', defaultSociety: 'Gaur City 1 & 2 Green Council', state: 'Delhi NCR', coords: '28.5982° N, 77.4339° E' },
];

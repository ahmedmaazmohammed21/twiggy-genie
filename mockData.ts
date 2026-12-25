import rawRestaurants from './restaurants.json';
import rawDishes from './dishes.json';
import rawIntents from './intents.json';
import type {
  DatasetAllergen,
  DatasetDish,
  DatasetIntent,
  DatasetRestaurant,
  MenuItem,
  OrderRecord,
  Restaurant,
  UserProfile,
} from '../types/domain';

export const HERO_IMAGE = '/src/assets/images/hero_indian_feast_1797931840488.jpg';

export const IMG_BIRYANI = '/src/assets/images/dish_hyderabadi_biryani_1797931838481.jpg';
export const IMG_BUTTER_CHICKEN = '/src/assets/images/dish_butter_chicken_1797931838761.jpg';
export const IMG_DOSA = '/src/assets/images/dish_masala_dosa_1797931839107.jpg';
export const IMG_PANEER = '/src/assets/images/dish_paneer_tikka_1797931840637.jpg';
export const IMG_GULAB_JAMUN = '/src/assets/images/dish_gulab_jamun_1797931840426.jpg';

const CUISINE_IMAGE_MAP: Record<string, string | undefined> = {
  Biryani: IMG_BIRYANI,
  'North Indian': IMG_BUTTER_CHICKEN,
  'South Indian': IMG_DOSA,
  'Street Food': IMG_PANEER,
  Healthy: IMG_PANEER,
  Desserts: IMG_GULAB_JAMUN,
  Chinese: undefined,
  Seafood: undefined,
};

const CUISINE_TONE_MAP: Record<string, NonNullable<MenuItem['cardTone']>> = {
  'South Indian': 'forest',
  'North Indian': 'amber',
  Biryani: 'amber',
  Desserts: 'stone',
  'Street Food': 'amber',
  Healthy: 'forest',
  Chinese: 'slate',
  Seafood: 'slate',
};

/** Exact unmodified official dataset arrays. */
export const RAW_RESTAURANTS = rawRestaurants as DatasetRestaurant[];
export const RAW_DISHES = rawDishes as DatasetDish[];
export const SAMPLE_INTENTS = rawIntents as DatasetIntent[];

/** All 120 restaurants from `src/data/restaurants.json` with original IDs and fields preserved verbatim. */
export const DATASET_RESTAURANTS: Restaurant[] = RAW_RESTAURANTS.map((r) => ({
  ...r,
  imageUrl: CUISINE_IMAGE_MAP[r.cuisine],
}));

const RESTAURANT_MAP = new Map<string, Restaurant>(
  DATASET_RESTAURANTS.map((r) => [r.id, r])
);

/** All 3,000 dishes from `src/data/dishes.json` with original IDs and fields preserved verbatim. */
export const DATASET_DISHES: MenuItem[] = RAW_DISHES.map((d) => {
  const parent = RESTAURANT_MAP.get(d.restaurant_id);
  const cuisine = parent?.cuisine ?? 'Kitchen';
  return {
    ...d,
    restaurantName: parent?.name ?? d.restaurant_id,
    restaurantCity: parent?.city ?? '',
    restaurantCuisine: cuisine,
    restaurantIsOpen: parent?.is_open ?? false,
    restaurantOpenHours: parent?.open_hours ?? '',
    restaurantPriceBand: parent?.price_band ?? 2,
    cardTone: CUISINE_TONE_MAP[cuisine] ?? 'stone',
  };
});

export const DATASET_STATS = {
  restaurantCount: DATASET_RESTAURANTS.length,
  openRestaurantCount: DATASET_RESTAURANTS.filter((r) => r.is_open).length,
  closedRestaurantCount: DATASET_RESTAURANTS.filter((r) => !r.is_open).length,
  dishCount: DATASET_DISHES.length,
  intentCount: SAMPLE_INTENTS.length,
  jainDishCount: DATASET_DISHES.filter((d) => d.jain_friendly).length,
};

export const ALL_CITIES: string[] = Array.from(
  new Set(DATASET_RESTAURANTS.map((r) => r.city))
);

export const ALL_CUISINES: string[] = Array.from(
  new Set(DATASET_RESTAURANTS.map((r) => r.cuisine))
);

export const CANONICAL_ALLERGENS: DatasetAllergen[] = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
];

export const DEFAULT_PROFILE: UserProfile = {
  name: 'Ananya Rao',
  email: 'ananya.rao@example.com',
  phone: '+91 98450 11234',
  city: 'Bengaluru',
  dietPreference: 'veg',
  allergies: ['peanut'],
  budget: 500,
  spiceTolerance: 'Medium',
  avoidOnionGarlic: false,
  deliveryInstructions: 'Leave with building security if unreachable. No single-use cutlery.',
  activeAddressId: 'addr-blr',
  addresses: [
    {
      id: 'addr-blr',
      label: 'Home (Bengaluru)',
      line1: 'Flat 402, Banyan Terrace, 12th Main',
      neighborhood: 'Indiranagar',
      city: 'Bengaluru',
      pincode: '560038',
    },
    {
      id: 'addr-mum',
      label: 'Office (Mumbai)',
      line1: '3rd Floor, Seafront Plaza, Linking Road',
      neighborhood: 'Bandra West',
      city: 'Mumbai',
      pincode: '400050',
    },
  ],
};

/**
 * Sample preview orders referencing real open dataset restaurants and dish IDs:
 * - R001 "Chaat Hub 1" (Bengaluru, open): D0001 "Mysore Masala Dosa" (₹343), D0006 "Medu Vada" (₹343)
 * - R019 "Royal Co 19" (Bengaluru, open): D0453 "Schezwan Fried Rice" (₹228)
 */
export const INITIAL_ORDERS: OrderRecord[] = [
  {
    id: 'TG-2048',
    placedAt: 'Today, 1:12 PM',
    restaurantName: 'Chaat Hub 1',
    restaurantNeighborhood: 'Bengaluru',
    status: 'OUT_FOR_DELIVERY',
    estimatedArrival: '14 mins away',
    items: [
      {
        menuItemId: 'D0001',
        name: 'Mysore Masala Dosa',
        restaurantName: 'Chaat Hub 1',
        priceInr: 343,
        quantity: 1,
        diet: 'veg',
      },
      {
        menuItemId: 'D0006',
        name: 'Medu Vada',
        restaurantName: 'Chaat Hub 1',
        priceInr: 343,
        quantity: 1,
        diet: 'veg',
      },
    ],
    subtotalInr: 686,
    deliveryFeeInr: 0,
    platformFeeInr: 8,
    gstInr: 34,
    totalInr: 728,
    deliveryAddress: 'Flat 402, Banyan Terrace, 12th Main, Indiranagar, Bengaluru 560038',
    courierName: 'Karthik Shetty',
    courierPhone: '+91 90081 44510',
    paymentMethod: 'Sample Preview Order',
    isPreviewOrder: true,
  },
  {
    id: 'TG-1982',
    placedAt: '18 Dec 2026, 8:24 PM',
    restaurantName: 'Royal Co 19',
    restaurantNeighborhood: 'Bengaluru',
    status: 'DELIVERED',
    estimatedArrival: 'Delivered in 29 mins',
    items: [
      {
        menuItemId: 'D0453',
        name: 'Schezwan Fried Rice',
        restaurantName: 'Royal Co 19',
        priceInr: 228,
        quantity: 2,
        diet: 'veg',
      },
    ],
    subtotalInr: 456,
    deliveryFeeInr: 39,
    platformFeeInr: 8,
    gstInr: 23,
    totalInr: 526,
    deliveryAddress: 'Flat 402, Banyan Terrace, 12th Main, Indiranagar, Bengaluru 560038',
    courierName: 'Rohan Nair',
    courierPhone: '+91 97402 88219',
    paymentMethod: 'Sample Preview Order',
    isPreviewOrder: true,
  },
];

export const DEFAULT_CART_ROWS: Array<{ menuItemId: string; quantity: number }> = [
  { menuItemId: 'D0001', quantity: 1 },
  { menuItemId: 'D0007', quantity: 1 },
];

export type AppView = 'home' | 'genie' | 'discover' | 'profile' | 'orders';

/** Canonical `veg_type` values from the official Twiggy Genie dishes.json dataset. */
export type VegType = 'veg' | 'egg' | 'nonveg';

/** Canonical allergen codes from the official Twiggy Genie dishes.json dataset. */
export type DatasetAllergen =
  | 'dairy'
  | 'egg'
  | 'gluten'
  | 'peanut'
  | 'shellfish'
  | 'soy'
  | 'tree_nut';

/** Canonical backend diet values (`veg`, `jain`, `eggetarian`, `nonveg`). */
export type DietPreference = 'veg' | 'eggetarian' | 'jain' | 'nonveg';

export type SpicePreference = 'Mild' | 'Medium' | 'Spicy';

/** Exact backend order lifecycle statuses. */
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

/** Exact schema of each record in `src/data/restaurants.json` (120 records). */
export interface DatasetRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: 1 | 2 | 3;
}

/** Exact schema of each record in `src/data/dishes.json` (3,000 records). */
export interface DatasetDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

/** Exact schema of each record in `src/data/intents.json` (40 records). */
export interface DatasetIntent {
  id: number;
  profile: {
    diet: string;
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: Record<string, boolean | string | number | undefined>;
}

/** Official restaurant record enriched with display image and optional live backend ETA/distance fields. */
export interface Restaurant extends DatasetRestaurant {
  imageUrl?: string;
  distance_km?: number | null;
  estimated_travel_minutes?: number | null;
  estimated_delivery_minutes?: number | null;
  veg_dish_count?: number;
  untrusted_description?: boolean;
}

/** Official dish record enriched with parent-restaurant metadata and optional live backend ETA. */
export interface MenuItem extends DatasetDish {
  restaurantName: string;
  restaurantCity: string;
  restaurantCuisine: string;
  restaurantIsOpen: boolean;
  restaurantOpenHours: string;
  restaurantPriceBand: 1 | 2 | 3;
  estimated_delivery_minutes?: number | null;
  imageUrl?: string;
  cardTone?: 'forest' | 'slate' | 'amber' | 'stone';
}

export interface CartItem {
  item: MenuItem;
  quantity: number;
}

export interface SavedAddress {
  id: string;
  label: string;
  line1: string;
  neighborhood: string;
  city: string;
  pincode: string;
}

export interface UserProfile {
  id?: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  dietPreference: DietPreference;
  allergies: string[];
  budget: number;
  spiceTolerance: SpicePreference;
  avoidOnionGarlic: boolean;
  deliveryInstructions: string;
  activeAddressId: string;
  addresses: SavedAddress[];
  isEvalUser?: boolean;
}

export interface BackendUser {
  id: string;
  email: string;
  name: string;
  phone: string;
  address_line1: string;
  neighborhood: string;
  city: string;
  pincode: string;
  diet: string;
  allergens: string[];
  budget: number | null;
  spice_tolerance: string;
  avoid_onion_garlic: boolean;
  delivery_instructions: string;
  is_eval_user: boolean;
}

export interface BackendCartItem {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  restaurant_is_open: boolean;
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: string[];
  unit_price_inr: number;
  quantity: number;
  line_total_inr: number;
  prep_minutes: number;
}

export interface BackendCart {
  items: BackendCartItem[];
  item_count: number;
  subtotal_inr: number;
  delivery_fee_inr: number;
  platform_fee_inr: number;
  gst_inr: number;
  total_inr: number;
  requires_high_value_confirm: boolean;
  estimated_delivery_minutes: number;
  allergen_warnings: string[];
  closed_restaurant_items: string[];
}

export interface PreviewOrderResult {
  confirmation_id: string;
  expires_at: string;
  user_id: string;
  cart: BackendCart;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  confirmation_message: string;
}

export interface OrderItemSnapshot {
  menuItemId: string;
  name: string;
  restaurantName: string;
  priceInr: number;
  quantity: number;
  diet: VegType;
}

export interface OrderRecord {
  id: string;
  placedAt: string;
  restaurantName: string;
  restaurantNeighborhood: string;
  status: OrderStatus;
  estimatedArrival: string;
  items: OrderItemSnapshot[];
  subtotalInr: number;
  deliveryFeeInr: number;
  platformFeeInr: number;
  gstInr: number;
  totalInr: number;
  deliveryAddress: string;
  deliveryInstructions?: string;
  confirmationId?: string;
  courierName?: string;
  courierPhone?: string;
  paymentMethod: string;
  isPreviewOrder?: boolean;
}

export interface ChatToolTrace {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  recommendedItemIds?: string[];
  recommendedRestaurantIds?: string[];
  appliedFiltersNote?: string;
  intentId?: number;
  requiresConfirmation?: boolean;
  requiresClarification?: boolean;
  safetyNote?: string;
  safetyNotes?: string[];
  provider?: string;
  model?: string | null;
  toolCalls?: ChatToolTrace[];
  preview?: PreviewOrderResult | null;
  order?: OrderRecord | null;
  latencyMs?: number;
  estimatedCostUsd?: number | null;
}

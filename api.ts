import {
  DATASET_DISHES,
  DATASET_RESTAURANTS,
  DATASET_STATS,
  DEFAULT_PROFILE,
  SAMPLE_INTENTS,
} from '../data/mockData';
import {
  findAllergenConflicts,
  formatInr,
  getAllergenLabel,
  getDietPreferenceLabel,
  matchesDietPreference,
  normalizeAllergen,
  normalizeDietPreference,
} from '../lib/format';
import type {
  BackendCart,
  BackendUser,
  ChatMessage,
  ChatToolTrace,
  DatasetIntent,
  DietPreference,
  MenuItem,
  OrderRecord,
  OrderStatus,
  PreviewOrderResult,
  Restaurant,
  SpicePreference,
  UserProfile,
  VegType,
} from '../types/domain';

/**
 * Twiggy Genie API & dataset service layer.
 *
 * When `VITE_API_BASE_URL` is configured, all auth, profile, restaurant/menu queries,
 * cart mutations, order previews/placement/tracking/cancellation, and Genie AI chat turns
 * execute against the real Python FastAPI backend using an in-memory Bearer JWT.
 *
 * When `VITE_API_BASE_URL` is unset, read-only official dataset browsing remains available
 * locally without fabricating login, AI responses, or order confirmations.
 */

const RAW_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
export const API_BASE_URL = RAW_BASE_URL;

export function isBackendConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

// Bearer JWT is held strictly in memory (never localStorage) to reduce XSS exposure.
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  if (!isBackendConfigured()) {
    throw new ApiError(
      'Backend API URL is not configured (set VITE_API_BASE_URL).',
      0,
      'BACKEND_NOT_CONFIGURED'
    );
  }

  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.auth !== false && inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the Twiggy Genie backend server. Check that FastAPI is running and CORS allows this origin.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    let code: string | undefined;
    try {
      const payload = (await response.json()) as { detail?: string | Array<{ msg?: string }>; code?: string };
      if (typeof payload.detail === 'string') {
        detail = payload.detail;
      } else if (Array.isArray(payload.detail) && payload.detail[0]?.msg) {
        detail = payload.detail.map((e) => e.msg).join('; ');
      }
      code = payload.code;
    } catch {
      // Keep default HTTP status message
    }
    throw new ApiError(detail, response.status, code);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

const LOCAL_RESTAURANT_BY_ID = new Map<string, Restaurant>(
  DATASET_RESTAURANTS.map((r) => [r.id, r])
);
const DISH_BY_ID = new Map<string, MenuItem>(DATASET_DISHES.map((d) => [d.id, d]));

interface BackendRestaurantPayload {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  untrusted_description?: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: 1 | 2 | 3;
  distance_km?: number | null;
  estimated_travel_minutes?: number | null;
  estimated_delivery_minutes?: number | null;
  veg_dish_count?: number;
}

interface BackendDishPayload {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  restaurant_cuisine: string;
  restaurant_is_open: boolean;
  restaurant_open_hours: string;
  restaurant_price_band: 1 | 2 | 3;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  estimated_delivery_minutes?: number | null;
}

export interface BackendOrderPayload {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  status: OrderStatus;
  subtotal_inr: number;
  delivery_fee_inr: number;
  platform_fee_inr: number;
  gst_inr: number;
  total_inr: number;
  estimated_minutes: number;
  delivery_address: string;
  delivery_instructions: string;
  confirmation_id: string;
  created_at: string;
  updated_at: string;
  items: Array<{
    dish_id: string;
    restaurant_id: string;
    restaurant_name: string;
    dish_name: string;
    veg_type: VegType;
    allergens: string[];
    unit_price_inr: number;
    quantity: number;
  }>;
}

export interface BackendChatResponse {
  reply: string;
  provider: string;
  model?: string | null;
  tool_calls: ChatToolTrace[];
  recommended_dishes: BackendDishPayload[];
  recommended_restaurants: BackendRestaurantPayload[];
  cart: BackendCart;
  preview: PreviewOrderResult | null;
  order: BackendOrderPayload | null;
  safety_notes: string[];
  requires_clarification: boolean;
  requires_confirmation: boolean;
  latency_ms: number;
  estimated_cost_usd?: number | null;
}

export interface BackendChatTurn {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  tool_calls: ChatToolTrace[];
  recommended_dish_ids: string[];
  recommended_restaurant_ids: string[];
  safety_notes: string[];
  confirmation_id: string | null;
  provider: string;
  created_at: string;
}

export function mapBackendRestaurant(r: BackendRestaurantPayload): Restaurant {
  const local = LOCAL_RESTAURANT_BY_ID.get(r.id);
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    open_hours: r.open_hours,
    is_open: r.is_open,
    price_band: r.price_band,
    imageUrl: local?.imageUrl,
    distance_km: r.distance_km,
    estimated_travel_minutes: r.estimated_travel_minutes,
    estimated_delivery_minutes: r.estimated_delivery_minutes,
    veg_dish_count: r.veg_dish_count,
    untrusted_description: r.untrusted_description,
  };
}

export function mapBackendDish(d: BackendDishPayload): MenuItem {
  const local = DISH_BY_ID.get(d.id);
  return {
    id: d.id,
    restaurant_id: d.restaurant_id,
    name: d.name,
    veg_type: d.veg_type,
    jain_friendly: d.jain_friendly,
    spice_level: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prep_minutes: d.prep_minutes,
    rating: d.rating,
    restaurantName: d.restaurant_name,
    restaurantCity: d.restaurant_city,
    restaurantCuisine: d.restaurant_cuisine,
    restaurantIsOpen: d.restaurant_is_open,
    restaurantOpenHours: d.restaurant_open_hours,
    restaurantPriceBand: d.restaurant_price_band,
    estimated_delivery_minutes: d.estimated_delivery_minutes,
    imageUrl: local?.imageUrl,
    cardTone: local?.cardTone ?? 'stone',
  };
}

export function backendUserToProfile(user: BackendUser, base?: UserProfile): UserProfile {
  const fallback = base ?? DEFAULT_PROFILE;
  const addressLine = user.address_line1 || fallback.addresses[0]?.line1 || '';
  const neighborhood = user.neighborhood || fallback.addresses[0]?.neighborhood || '';
  const pincode = user.pincode || fallback.addresses[0]?.pincode || '';

  const spiceRaw = (user.spice_tolerance || 'Medium').trim();
  const spiceTolerance: SpicePreference =
    spiceRaw === 'Mild' || spiceRaw === 'Spicy' ? spiceRaw : 'Medium';

  return {
    id: user.id,
    name: user.name || 'Twiggy Guest',
    email: user.email,
    phone: user.phone || '',
    city: user.city || 'Bengaluru',
    dietPreference: normalizeDietPreference(user.diet),
    allergies: Array.isArray(user.allergens)
      ? Array.from(new Set(user.allergens.map(normalizeAllergen).filter(Boolean)))
      : [],
    budget: typeof user.budget === 'number' ? user.budget : 500,
    spiceTolerance,
    avoidOnionGarlic: Boolean(user.avoid_onion_garlic),
    deliveryInstructions: user.delivery_instructions || '',
    activeAddressId: 'addr-primary',
    addresses: [
      {
        id: 'addr-primary',
        label: `Primary (${user.city})`,
        line1: addressLine,
        neighborhood,
        city: user.city,
        pincode,
      },
    ],
    isEvalUser: user.is_eval_user,
  };
}

function formatTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function backendOrderToRecord(order: BackendOrderPayload): OrderRecord {
  const statusLabel: Record<OrderStatus, string> = {
    PLACED: `${order.estimated_minutes} mins estimate`,
    ACCEPTED: `${Math.max(10, order.estimated_minutes - 4)} mins estimate`,
    PREPARING: `${Math.max(8, order.estimated_minutes - 8)} mins estimate`,
    OUT_FOR_DELIVERY: 'On the way now',
    DELIVERED: 'Delivered',
    CANCELLED: 'Cancelled',
  };

  return {
    id: order.id,
    placedAt: formatTimestamp(order.created_at),
    restaurantName: order.restaurant_name,
    restaurantNeighborhood: order.restaurant_city,
    status: order.status,
    estimatedArrival: statusLabel[order.status] ?? `${order.estimated_minutes} mins`,
    items: order.items.map((item) => ({
      menuItemId: item.dish_id,
      name: item.dish_name,
      restaurantName: item.restaurant_name,
      priceInr: item.unit_price_inr,
      quantity: item.quantity,
      diet: item.veg_type,
    })),
    subtotalInr: order.subtotal_inr,
    deliveryFeeInr: order.delivery_fee_inr,
    platformFeeInr: order.platform_fee_inr,
    gstInr: order.gst_inr,
    totalInr: order.total_inr,
    deliveryAddress: order.delivery_address,
    deliveryInstructions: order.delivery_instructions,
    confirmationId: order.confirmation_id,
    paymentMethod: 'Backend Confirmed Order',
    isPreviewOrder: false,
  };
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== 'All') {
      qs.set(key, String(value));
    }
  });
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export const authApi = {
  health(): Promise<{ status: string; service: string; database: string }> {
    return apiRequest('/health', { auth: false });
  },
  signup(payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    diet: DietPreference;
    allergens: string[];
    budget: number;
    phone?: string;
    address_line1?: string;
    neighborhood?: string;
    pincode?: string;
  }): Promise<{ token: string; user: BackendUser }> {
    return apiRequest('/api/auth/signup', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(payload),
    });
  },
  login(email: string, password: string): Promise<{ token: string; user: BackendUser }> {
    return apiRequest('/api/auth/login', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ email, password }),
    });
  },
  me(): Promise<BackendUser> {
    return apiRequest('/api/me');
  },
  getProfile(): Promise<BackendUser> {
    return apiRequest('/api/profile');
  },
  updateProfile(payload: {
    name?: string;
    phone?: string;
    address_line1?: string;
    neighborhood?: string;
    city?: string;
    pincode?: string;
    diet?: DietPreference;
    allergens?: string[];
    budget?: number;
    spice_tolerance?: SpicePreference;
    avoid_onion_garlic?: boolean;
    delivery_instructions?: string;
  }): Promise<BackendUser> {
    return apiRequest('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};

export const catalogApi = {
  async searchRestaurants(filters?: {
    query?: string;
    city?: string;
    cuisine?: string;
    priceBand?: number;
    minRating?: number;
    maxEtaMinutes?: number;
    onlyOpen?: boolean;
    vegOnly?: boolean;
    limit?: number;
  }): Promise<Restaurant[]> {
    const qs = buildQuery({
      query: filters?.query,
      city: filters?.city,
      cuisine: filters?.cuisine,
      price_band: filters?.priceBand,
      min_rating: filters?.minRating,
      max_eta_minutes: filters?.maxEtaMinutes,
      only_open: filters?.onlyOpen ? 'true' : undefined,
      veg_only: filters?.vegOnly ? 'true' : undefined,
      limit: filters?.limit ?? 120,
    });
    const rows = await apiRequest<BackendRestaurantPayload[]>(`/api/restaurants${qs}`, {
      auth: false,
    });
    return rows.map(mapBackendRestaurant);
  },
  async getMenu(filters?: {
    restaurantId?: string;
    query?: string;
    city?: string;
    cuisine?: string;
    priceBand?: number;
    vegType?: VegType;
    diet?: DietPreference;
    jainOnly?: boolean;
    excludeAllergens?: string[];
    maxPrice?: number;
    spiceLevel?: number;
    maxPrepMinutes?: number;
    minRating?: number;
    onlyOpen?: boolean;
    limit?: number;
  }): Promise<MenuItem[]> {
    const qs = buildQuery({
      restaurant_id: filters?.restaurantId,
      query: filters?.query,
      city: filters?.city,
      cuisine: filters?.cuisine,
      price_band: filters?.priceBand,
      veg_type: filters?.vegType,
      diet: filters?.diet,
      jain_only: filters?.jainOnly ? 'true' : undefined,
      exclude_allergens:
        filters?.excludeAllergens && filters.excludeAllergens.length > 0
          ? filters.excludeAllergens.join(',')
          : undefined,
      max_price: filters?.maxPrice,
      spice_level: filters?.spiceLevel,
      max_prep_minutes: filters?.maxPrepMinutes,
      min_rating: filters?.minRating,
      only_open: filters?.onlyOpen ? 'true' : undefined,
      limit: filters?.limit ?? 200,
    });
    const rows = await apiRequest<BackendDishPayload[]>(`/api/menu${qs}`, { auth: false });
    return rows.map(mapBackendDish);
  },
  getIntents(): Promise<DatasetIntent[]> {
    return apiRequest<DatasetIntent[]>('/api/intents', { auth: false });
  },
};

export const cartApi = {
  getCart(): Promise<BackendCart> {
    return apiRequest('/api/cart');
  },
  addItem(dishId: string, quantity = 1): Promise<BackendCart> {
    return apiRequest('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id: dishId, quantity }),
    });
  },
  updateItem(dishId: string, quantity: number): Promise<BackendCart> {
    return apiRequest(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PUT',
      body: JSON.stringify({ quantity }),
    });
  },
  removeItem(dishId: string): Promise<BackendCart> {
    return apiRequest(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'DELETE',
    });
  },
  clearCart(): Promise<BackendCart> {
    return apiRequest('/api/cart', {
      method: 'DELETE',
    });
  },
};

export const ordersApi = {
  previewOrder(deliveryAddress?: string): Promise<PreviewOrderResult> {
    return apiRequest('/api/orders/preview', {
      method: 'POST',
      body: JSON.stringify({ delivery_address: deliveryAddress ?? null }),
    });
  },
  async placeOrder(payload: {
    confirmationId: string;
    confirmHighValue?: boolean;
    deliveryInstructions?: string;
  }): Promise<OrderRecord> {
    const res = await apiRequest<BackendOrderPayload>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        confirmation_id: payload.confirmationId,
        confirm_high_value: Boolean(payload.confirmHighValue),
        delivery_instructions: payload.deliveryInstructions ?? null,
      }),
    });
    return backendOrderToRecord(res);
  },
  async listOrders(): Promise<OrderRecord[]> {
    const rows = await apiRequest<BackendOrderPayload[]>('/api/orders');
    return rows.map(backendOrderToRecord);
  },
  async trackOrder(orderId: string): Promise<OrderRecord> {
    const row = await apiRequest<BackendOrderPayload>(`/api/orders/${encodeURIComponent(orderId)}`);
    return backendOrderToRecord(row);
  },
  async advanceStatus(orderId: string): Promise<OrderRecord> {
    const row = await apiRequest<BackendOrderPayload>(
      `/api/orders/${encodeURIComponent(orderId)}/advance`,
      { method: 'POST' }
    );
    return backendOrderToRecord(row);
  },
  async cancelOrder(orderId: string): Promise<OrderRecord> {
    const row = await apiRequest<BackendOrderPayload>(
      `/api/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: 'POST' }
    );
    return backendOrderToRecord(row);
  },
};

export const chatApi = {
  sendMessage(payload: {
    message: string;
    confirmationId?: string;
    confirmHighValue?: boolean;
    reset?: boolean;
  }): Promise<BackendChatResponse> {
    return apiRequest('/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: payload.message,
        confirmation_id: payload.confirmationId ?? null,
        confirm_high_value: Boolean(payload.confirmHighValue),
        reset: Boolean(payload.reset),
      }),
    });
  },
  getHistory(): Promise<BackendChatTurn[]> {
    return apiRequest('/api/chat/history');
  },
};

// ---------------------------------------------------------------------------
// Read-only official dataset catalog helpers (used for instant UI & offline browse)
// ---------------------------------------------------------------------------

const STORAGE_KEYS = {
  profile: 'twiggy_genie_profile_v2',
} as const;

export const restaurantService = {
  list(filters?: {
    city?: string;
    cuisine?: string;
    onlyOpen?: boolean;
    priceBand?: number;
    minRating?: number;
    query?: string;
  }): Restaurant[] {
    const q = filters?.query?.trim().toLowerCase() ?? '';
    return DATASET_RESTAURANTS.filter((r) => {
      if (filters?.onlyOpen && !r.is_open) return false;
      if (filters?.city && filters.city !== 'All' && r.city !== filters.city) return false;
      if (filters?.cuisine && filters.cuisine !== 'All' && r.cuisine !== filters.cuisine) {
        return false;
      }
      if (filters?.priceBand && r.price_band !== filters.priceBand) return false;
      if (typeof filters?.minRating === 'number' && r.rating < filters.minRating) return false;
      if (!q) return true;
      return `${r.id} ${r.name} ${r.city} ${r.cuisine} ${r.description}`
        .toLowerCase()
        .includes(q);
    });
  },
  getById(id: string): Restaurant | undefined {
    return LOCAL_RESTAURANT_BY_ID.get(id);
  },
};

export const menuService = {
  list(filters?: {
    restaurantId?: string;
    city?: string;
    cuisine?: string;
    priceBand?: 1 | 2 | 3;
    onlyOpen?: boolean;
    vegType?: VegType;
    dietPreference?: DietPreference;
    jainOnly?: boolean;
    excludeAllergens?: string[];
    maxPrice?: number;
    maxPrepMinutes?: number;
    spiceLevel?: number;
    minSpice?: number;
    minRating?: number;
    query?: string;
  }): MenuItem[] {
    const q = filters?.query?.trim().toLowerCase() ?? '';
    return DATASET_DISHES.filter((item) => {
      if (filters?.onlyOpen && !item.restaurantIsOpen) return false;
      if (filters?.restaurantId && item.restaurant_id !== filters.restaurantId) return false;
      if (filters?.city && filters.city !== 'All' && item.restaurantCity !== filters.city) {
        return false;
      }
      if (
        filters?.cuisine &&
        filters.cuisine !== 'All' &&
        item.restaurantCuisine !== filters.cuisine
      ) {
        return false;
      }
      if (filters?.priceBand && item.restaurantPriceBand !== filters.priceBand) return false;
      if (filters?.vegType && item.veg_type !== filters.vegType) return false;
      if (filters?.jainOnly && (!item.jain_friendly || item.veg_type !== 'veg')) return false;
      if (filters?.dietPreference && !matchesDietPreference(item, filters.dietPreference)) {
        return false;
      }
      if (
        filters?.excludeAllergens &&
        filters.excludeAllergens.length > 0 &&
        findAllergenConflicts(item, filters.excludeAllergens).length > 0
      ) {
        return false;
      }
      if (typeof filters?.maxPrice === 'number' && item.price > filters.maxPrice) return false;
      if (
        typeof filters?.maxPrepMinutes === 'number' &&
        item.prep_minutes > filters.maxPrepMinutes
      ) {
        return false;
      }
      if (typeof filters?.spiceLevel === 'number' && item.spice_level !== filters.spiceLevel) {
        return false;
      }
      if (typeof filters?.minSpice === 'number' && item.spice_level < filters.minSpice) {
        return false;
      }
      if (typeof filters?.minRating === 'number' && item.rating < filters.minRating) return false;
      if (!q) return true;
      return `${item.id} ${item.name} ${item.restaurantName} ${item.restaurantCity} ${item.restaurantCuisine} ${item.allergens.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  },
  getById(id: string): MenuItem | undefined {
    return DISH_BY_ID.get(id);
  },
};

export const intentService = {
  list(): DatasetIntent[] {
    return SAMPLE_INTENTS;
  },
  getById(id: number): DatasetIntent | undefined {
    return SAMPLE_INTENTS.find((intent) => intent.id === id);
  },
};

export const profileService = {
  load(): UserProfile {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.profile);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UserProfile>;
        const allergies = Array.isArray(parsed.allergies)
          ? Array.from(new Set(parsed.allergies.map(normalizeAllergen).filter(Boolean)))
          : DEFAULT_PROFILE.allergies;
        return {
          ...DEFAULT_PROFILE,
          ...parsed,
          city: parsed.city || DEFAULT_PROFILE.city,
          dietPreference: normalizeDietPreference(parsed.dietPreference),
          allergies,
          budget: typeof parsed.budget === 'number' ? parsed.budget : DEFAULT_PROFILE.budget,
        };
      }
    } catch {
      // Ignore storage read failures
    }
    return DEFAULT_PROFILE;
  },
  save(profile: UserProfile): void {
    try {
      localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
    } catch {
      // Ignore storage write failures
    }
  },
};

export const genieService = {
  buildWelcomeMessage(profile: UserProfile, isConnectedAndSignedIn = false): ChatMessage {
    const city = profile.city || 'Bengaluru';
    const allergies = profile.allergies.map(normalizeAllergen);
    const matchingOpen = menuService
      .list({
        onlyOpen: true,
        city,
        dietPreference: profile.dietPreference,
        excludeAllergens: allergies,
      })
      .sort((a, b) => b.rating - a.rating || a.price - b.price);

    const picks = matchingOpen.slice(0, 3);
    const allergyText =
      allergies.length > 0
        ? `Excludes ${allergies.map(getAllergenLabel).join(', ')}`
        : 'No profile allergens set';

    const note = `Open kitchens · ${city} · ${getDietPreferenceLabel(profile.dietPreference)} · ${allergyText} · Budget ${formatInr(profile.budget)}`;

    const intro = `Namaste, ${profile.name.split(' ')[0] || 'there'}! I have access to all ${DATASET_STATS.restaurantCount} restaurants (${DATASET_STATS.openRestaurantCount} open, ${DATASET_STATS.closedRestaurantCount} closed), ${DATASET_STATS.dishCount.toLocaleString('en-IN')} dishes, and ${DATASET_STATS.intentCount} official intents.`;
    const recNote =
      picks.length > 0
        ? ` Top-rated open matches in ${city} for your active profile (${matchingOpen.length} dishes) are shown below.`
        : ` No open dishes in ${city} matched all active profile filters — adjust diet or allergies in Profile.`;
    const modeNote = isConnectedAndSignedIn
      ? ' Connected to the live Twiggy Genie FastAPI backend — every cart mutation, order preview, and confirmation executes server-side.'
      : isBackendConfigured()
        ? ' Sign in under Profile to run live multi-turn AI ordering and save your cart to the backend.'
        : ' Backend URL not configured (set VITE_API_BASE_URL) — catalog browsing is read-only and no orders are simulated as placed.';

    return {
      id: 'msg-welcome',
      role: 'assistant',
      timestamp: 'Just now',
      content: `${intro}${recNote}${modeNote}`,
      recommendedItemIds: picks.map((p) => p.id),
      appliedFiltersNote: note,
    };
  },
};

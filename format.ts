import type { DietPreference, MenuItem, OrderStatus, VegType } from '../types/domain';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatInr(amount: number): string {
  return inrFormatter.format(Math.round(amount));
}

const ALLERGEN_LABELS: Record<string, string> = {
  dairy: 'Dairy',
  egg: 'Egg',
  gluten: 'Gluten',
  peanut: 'Peanut',
  shellfish: 'Shellfish',
  soy: 'Soy',
  tree_nut: 'Tree nut',
};

const ALLERGEN_ALIASES: Record<string, string> = {
  dairy: 'dairy',
  milk: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  gluten: 'gluten',
  wheat: 'gluten',
  peanut: 'peanut',
  peanuts: 'peanut',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nuts: 'tree_nut',
};

export function normalizeAllergen(value: string): string {
  const clean = value.trim().toLowerCase().replace(/\s+/g, ' ');
  return ALLERGEN_ALIASES[clean] ?? clean;
}

export function getAllergenLabel(code: string): string {
  const normalized = normalizeAllergen(code);
  if (ALLERGEN_LABELS[normalized]) return ALLERGEN_LABELS[normalized];
  return code
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function normalizeDietPreference(raw?: string): DietPreference {
  const value = (raw ?? '').trim().toLowerCase();
  if (value === 'pure-veg' || value === 'veg' || value === 'vegetarian') return 'veg';
  if (value === 'veg-and-egg' || value === 'eggetarian' || value === 'eggeterian' || value === 'egg') {
    return 'eggetarian';
  }
  if (value === 'jain') return 'jain';
  if (value === 'non-veg' || value === 'nonveg' || value === 'all') return 'nonveg';
  return 'veg';
}

export function getDietPreferenceLabel(pref: DietPreference): string {
  switch (pref) {
    case 'veg':
      return 'Vegetarian';
    case 'eggetarian':
      return 'Eggetarian (Veg + Egg)';
    case 'jain':
      return 'Jain-Friendly';
    case 'nonveg':
    default:
      return 'All Diets (incl. Non-Veg)';
  }
}

export function getVegTypeLabel(vegType: VegType): string {
  switch (vegType) {
    case 'veg':
      return 'Veg';
    case 'egg':
      return 'Egg';
    case 'nonveg':
    default:
      return 'Non-veg';
  }
}

export function getSpiceLabel(level: number): string {
  if (level <= 0) return 'No spice (0/5)';
  if (level === 1) return 'Mild (1/5)';
  if (level === 2) return 'Gentle (2/5)';
  if (level === 3) return 'Medium (3/5)';
  if (level === 4) return 'Spicy (4/5)';
  return 'Extra spicy (5/5)';
}

export function getPriceBandLabel(band: 1 | 2 | 3): string {
  if (band === 1) return '₹';
  if (band === 2) return '₹₹';
  return '₹₹₹';
}

export function matchesDietPreference(item: MenuItem, pref: DietPreference): boolean {
  switch (pref) {
    case 'veg':
      return item.veg_type === 'veg';
    case 'eggetarian':
      return item.veg_type === 'veg' || item.veg_type === 'egg';
    case 'jain':
      return item.jain_friendly === true && item.veg_type === 'veg';
    case 'nonveg':
    default:
      return true;
  }
}

export function findAllergenConflicts(item: MenuItem, userAllergies: string[]): string[] {
  if (!userAllergies.length || !item.allergens.length) return [];
  const normalizedUser = userAllergies.map(normalizeAllergen);
  return item.allergens.filter((allergen) => {
    const low = normalizeAllergen(allergen);
    return normalizedUser.some((u) => low === u || low.includes(u) || u.includes(low));
  });
}

export function getCartTotals(subtotal: number) {
  const freeDeliveryThreshold = 499;
  const deliveryFee = subtotal === 0 ? 0 : subtotal >= freeDeliveryThreshold ? 0 : 39;
  const platformFee = subtotal === 0 ? 0 : 8;
  const gst = subtotal === 0 ? 0 : Math.round(subtotal * 0.05);
  const grandTotal = subtotal + deliveryFee + platformFee + gst;
  const remainingForFreeDelivery = Math.max(0, freeDeliveryThreshold - subtotal);

  return {
    subtotal,
    deliveryFee,
    platformFee,
    gst,
    grandTotal,
    freeDeliveryThreshold,
    remainingForFreeDelivery,
  };
}

export const ORDER_STEPS: { status: OrderStatus; label: string; detail: string }[] = [
  { status: 'PLACED', label: 'Placed', detail: 'Order confirmed' },
  { status: 'ACCEPTED', label: 'Accepted', detail: 'Confirmed by kitchen' },
  { status: 'PREPARING', label: 'Preparing', detail: 'Cooking dishes' },
  { status: 'OUT_FOR_DELIVERY', label: 'Out for delivery', detail: 'On the way' },
  { status: 'DELIVERED', label: 'Delivered', detail: 'Handed over' },
];

export const NEXT_ORDER_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: 'ACCEPTED',
  ACCEPTED: 'PREPARING',
  PREPARING: 'OUT_FOR_DELIVERY',
  OUT_FOR_DELIVERY: 'DELIVERED',
};

export function getOrderStatusIndex(status: OrderStatus): number {
  return ORDER_STEPS.findIndex((step) => step.status === status);
}

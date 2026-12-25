import { useEffect, useMemo, useState } from 'react';
import { Clock, MapPin, Search, X } from 'lucide-react';
import { ALL_CITIES, ALL_CUISINES, CANONICAL_ALLERGENS } from '../data/mockData';
import type { MenuItem, Restaurant, UserProfile, VegType } from '../types/domain';
import { getAllergenLabel, getPriceBandLabel } from '../lib/format';
import {
  catalogApi,
  isBackendConfigured,
  menuService,
  restaurantService,
} from '../services/api';
import { RestaurantCard } from './RestaurantCard';
import { DishCard } from './DishCard';

interface DiscoveryViewProps {
  totalRestaurantsCount: number;
  totalDishesCount: number;
  profile: UserProfile;
  selectedRestaurantId: string | null;
  onSelectRestaurant: (id: string | null) => void;
  getQuantity: (menuItemId: string) => number;
  onAdd: (item: MenuItem) => void;
  onDecrement: (menuItemId: string) => void;
}

const RESTAURANTS_PAGE_SIZE = 12;
const DISHES_PAGE_SIZE = 24;
const MAX_PRICE_OPTIONS = [150, 200, 250, 300, 400, 500, 600, 750];
const MAX_PREP_OPTIONS = [10, 15, 20, 25, 30];
const MIN_RATING_OPTIONS = [3.5, 4.0, 4.3, 4.5];
const MAX_ETA_OPTIONS = [25, 30, 35, 45];
const SPICE_LEVEL_OPTIONS = [
  { value: '1', label: 'Spice 1 · Mild' },
  { value: '2', label: 'Spice 2 · Gentle' },
  { value: '3', label: 'Spice 3 · Medium' },
  { value: '4', label: 'Spice 4 · Spicy' },
  { value: '5', label: 'Spice 5 · Extra spicy' },
  { value: '0', label: 'Spice 0 · No spice' },
];

export function DiscoveryView({
  totalRestaurantsCount,
  totalDishesCount,
  profile,
  selectedRestaurantId,
  onSelectRestaurant,
  getQuantity,
  onAdd,
  onDecrement,
}: DiscoveryViewProps) {
  const [query, setQuery] = useState('');
  const [city, setCity] = useState<string>('All');
  const [cuisine, setCuisine] = useState<string>('All');
  const [priceBand, setPriceBand] = useState<string>('All');
  const [maxPrice, setMaxPrice] = useState<string>('All');
  const [spiceLevel, setSpiceLevel] = useState<string>('All');
  const [maxPrepMinutes, setMaxPrepMinutes] = useState<string>('All');
  const [minRating, setMinRating] = useState<string>('All');
  const [maxEta, setMaxEta] = useState<string>('All');
  const [vegTypeFilter, setVegTypeFilter] = useState<'All' | VegType>('All');
  const [openOnly, setOpenOnly] = useState<boolean>(true);
  const [jainOnly, setJainOnly] = useState<boolean>(false);
  const [applyProfileDiet, setApplyProfileDiet] = useState<boolean>(false);
  const [respectProfileAllergies, setRespectProfileAllergies] = useState<boolean>(true);
  const [extraExcludedAllergens, setExtraExcludedAllergens] = useState<string[]>([]);
  const [visibleRestaurants, setVisibleRestaurants] = useState(RESTAURANTS_PAGE_SIZE);
  const [visibleDishes, setVisibleDishes] = useState(DISHES_PAGE_SIZE);

  // Optional live backend query results
  const backendReady = isBackendConfigured();
  const [liveRestaurants, setLiveRestaurants] = useState<Restaurant[] | null>(null);
  const [liveDishes, setLiveDishes] = useState<MenuItem[] | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const activeExcludedAllergens = useMemo(() => {
    const merged = new Set<string>(extraExcludedAllergens);
    if (respectProfileAllergies) {
      profile.allergies.forEach((a) => merged.add(a));
    }
    return Array.from(merged);
  }, [extraExcludedAllergens, respectProfileAllergies, profile.allergies]);

  const parsedPriceBand: 1 | 2 | 3 | undefined =
    priceBand === '1' || priceBand === '2' || priceBand === '3'
      ? (Number(priceBand) as 1 | 2 | 3)
      : undefined;

  useEffect(() => {
    setVisibleRestaurants(RESTAURANTS_PAGE_SIZE);
    setVisibleDishes(DISHES_PAGE_SIZE);
  }, [
    query,
    city,
    cuisine,
    priceBand,
    maxPrice,
    spiceLevel,
    maxPrepMinutes,
    minRating,
    maxEta,
    vegTypeFilter,
    openOnly,
    jainOnly,
    applyProfileDiet,
    activeExcludedAllergens,
    selectedRestaurantId,
  ]);

  useEffect(() => {
    if (!backendReady) {
      setLiveRestaurants(null);
      setLiveDishes(null);
      setLiveError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const [rList, dList] = await Promise.all([
          catalogApi.searchRestaurants({
            city,
            cuisine,
            onlyOpen: openOnly,
            priceBand: parsedPriceBand,
            minRating: minRating === 'All' ? undefined : Number(minRating),
            maxEtaMinutes: maxEta === 'All' ? undefined : Number(maxEta),
            query,
            limit: 120,
          }),
          catalogApi.getMenu({
            restaurantId: selectedRestaurantId ?? undefined,
            city: selectedRestaurantId ? undefined : city,
            cuisine: selectedRestaurantId ? undefined : cuisine,
            priceBand: selectedRestaurantId ? undefined : parsedPriceBand,
            onlyOpen: selectedRestaurantId ? undefined : openOnly,
            vegType: vegTypeFilter === 'All' ? undefined : vegTypeFilter,
            jainOnly,
            diet: applyProfileDiet ? profile.dietPreference : undefined,
            excludeAllergens: activeExcludedAllergens,
            maxPrice: maxPrice === 'All' ? undefined : Number(maxPrice),
            maxPrepMinutes: maxPrepMinutes === 'All' ? undefined : Number(maxPrepMinutes),
            spiceLevel: spiceLevel === 'All' ? undefined : Number(spiceLevel),
            minRating: minRating === 'All' ? undefined : Number(minRating),
            query,
            limit: selectedRestaurantId ? 100 : 250,
          }),
        ]);
        if (!cancelled) {
          setLiveRestaurants(rList);
          setLiveDishes(dList);
          setLiveError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLiveRestaurants(null);
          setLiveDishes(null);
          setLiveError(
            err instanceof Error
              ? `${err.message} Showing read-only local dataset.`
              : 'Backend unavailable. Showing read-only local dataset.'
          );
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    backendReady,
    city,
    cuisine,
    openOnly,
    parsedPriceBand,
    minRating,
    maxEta,
    query,
    selectedRestaurantId,
    vegTypeFilter,
    jainOnly,
    applyProfileDiet,
    profile.dietPreference,
    activeExcludedAllergens,
    maxPrice,
    maxPrepMinutes,
    spiceLevel,
  ]);

  const localRestaurants = useMemo(() => {
    return restaurantService.list({
      city,
      cuisine,
      onlyOpen: openOnly,
      priceBand: parsedPriceBand,
      minRating: minRating === 'All' ? undefined : Number(minRating),
      query,
    });
  }, [city, cuisine, openOnly, parsedPriceBand, minRating, query]);

  const localDishes = useMemo(() => {
    return menuService.list({
      restaurantId: selectedRestaurantId ?? undefined,
      city: selectedRestaurantId ? undefined : city,
      cuisine: selectedRestaurantId ? undefined : cuisine,
      priceBand: selectedRestaurantId ? undefined : parsedPriceBand,
      onlyOpen: selectedRestaurantId ? undefined : openOnly,
      vegType: vegTypeFilter === 'All' ? undefined : vegTypeFilter,
      jainOnly,
      dietPreference: applyProfileDiet ? profile.dietPreference : undefined,
      excludeAllergens: activeExcludedAllergens,
      maxPrice: maxPrice === 'All' ? undefined : Number(maxPrice),
      maxPrepMinutes: maxPrepMinutes === 'All' ? undefined : Number(maxPrepMinutes),
      spiceLevel: spiceLevel === 'All' ? undefined : Number(spiceLevel),
      minRating: minRating === 'All' ? undefined : Number(minRating),
      query,
    });
  }, [
    selectedRestaurantId,
    city,
    cuisine,
    parsedPriceBand,
    openOnly,
    vegTypeFilter,
    jainOnly,
    applyProfileDiet,
    profile.dietPreference,
    activeExcludedAllergens,
    maxPrice,
    maxPrepMinutes,
    spiceLevel,
    minRating,
    query,
  ]);

  const filteredRestaurants = liveRestaurants ?? localRestaurants;
  const filteredDishes = liveDishes ?? localDishes;

  const selectedRestaurant: Restaurant | null = selectedRestaurantId
    ? filteredRestaurants.find((r) => r.id === selectedRestaurantId) ??
      restaurantService.getById(selectedRestaurantId) ??
      null
    : null;

  const displayedRestaurants = filteredRestaurants.slice(0, visibleRestaurants);
  const displayedDishes = selectedRestaurantId
    ? filteredDishes
    : filteredDishes.slice(0, visibleDishes);

  const toggleExtraAllergen = (code: string) => {
    setExtraExcludedAllergens((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const resetFilters = () => {
    setQuery('');
    setCity('All');
    setCuisine('All');
    setPriceBand('All');
    setMaxPrice('All');
    setSpiceLevel('All');
    setMaxPrepMinutes('All');
    setMinRating('All');
    setMaxEta('All');
    setVegTypeFilter('All');
    setOpenOnly(true);
    setJainOnly(false);
    setApplyProfileDiet(false);
    setRespectProfileAllergies(true);
    setExtraExcludedAllergens([]);
    onSelectRestaurant(null);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--color-ink)] sm:text-4xl">
            Restaurants &amp; menu
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-muted)] tabular-nums">
            {liveRestaurants
              ? `Live database results across ${totalRestaurantsCount} restaurants and ${totalDishesCount.toLocaleString('en-IN')} dishes priced in INR (₹).`
              : `Read-only official dataset: ${totalRestaurantsCount} restaurants and ${totalDishesCount.toLocaleString('en-IN')} dishes priced in Indian Rupees (₹).`}
          </p>
        </div>

        {/* Search input */}
        <div className="relative w-full md:w-96">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--color-ink-subtle)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dish, ID (D0001, R001), city, cuisine..."
            aria-label="Search restaurants and dishes"
            className="h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] pr-9 pl-10 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-subtle)] focus:border-[var(--color-accent)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[var(--color-ink-subtle)] hover:text-[var(--color-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {liveError && (
        <p className="mt-4 rounded-lg border border-[var(--color-line)] bg-[#FEF9EC] px-3.5 py-2 text-xs text-[#7C4A12]">
          {liveError}
        </p>
      )}

      {/* Primary Filter Toolbar */}
      <div className="mt-6 space-y-3 border-b border-[var(--color-line)] pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="h-[38px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
          >
            <option value="All">All cities ({ALL_CITIES.length})</option>
            {ALL_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by price band"
            value={priceBand}
            onChange={(e) => setPriceBand(e.target.value)}
            className="h-[38px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
          >
            <option value="All">Any price band</option>
            <option value="1">₹ (Budget)</option>
            <option value="2">₹₹ (Moderate)</option>
            <option value="3">₹₹₹ (Premium)</option>
          </select>

          <select
            aria-label="Filter by maximum price in INR"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="h-[38px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] tabular-nums focus:border-[var(--color-accent)] focus:outline-none"
          >
            <option value="All">Any max price (₹)</option>
            {MAX_PRICE_OPTIONS.map((amount) => (
              <option key={amount} value={String(amount)}>
                Under ₹{amount}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by minimum rating"
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            className="h-[38px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] tabular-nums focus:border-[var(--color-accent)] focus:outline-none"
          >
            <option value="All">Any rating</option>
            {MIN_RATING_OPTIONS.map((r) => (
              <option key={r} value={String(r)}>
                ★ {r.toFixed(1)}+
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by spice level"
            value={spiceLevel}
            onChange={(e) => setSpiceLevel(e.target.value)}
            className="h-[38px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
          >
            <option value="All">Any spice level</option>
            {SPICE_LEVEL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by maximum preparation time"
            value={maxPrepMinutes}
            onChange={(e) => setMaxPrepMinutes(e.target.value)}
            className="h-[38px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] tabular-nums focus:border-[var(--color-accent)] focus:outline-none"
          >
            <option value="All">Any prep time</option>
            {MAX_PREP_OPTIONS.map((mins) => (
              <option key={mins} value={String(mins)}>
                ≤ {mins} min prep
              </option>
            ))}
          </select>

          {backendReady && (
            <select
              aria-label="Filter by maximum delivery ETA"
              value={maxEta}
              onChange={(e) => setMaxEta(e.target.value)}
              className="h-[38px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)] tabular-nums focus:border-[var(--color-accent)] focus:outline-none"
            >
              <option value="All">Any ETA</option>
              {MAX_ETA_OPTIONS.map((mins) => (
                <option key={mins} value={String(mins)}>
                  ≤ {mins} min ETA
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={resetFilters}
            className="ml-auto text-sm font-medium text-[var(--color-ink-muted)] underline hover:text-[var(--color-ink)] whitespace-nowrap"
          >
            Reset filters
          </button>
        </div>

        {/* Availability + Diet type row */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpenOnly((v) => !v)}
            className={`min-h-[36px] rounded-lg border px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              openOnly
                ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
            }`}
          >
            Open kitchens only
          </button>

          {(
            [
              { id: 'All', label: 'All food types' },
              { id: 'veg', label: 'Veg' },
              { id: 'egg', label: 'Egg' },
              { id: 'nonveg', label: 'Non-veg' },
            ] as const
          ).map((opt) => {
            const active = vegTypeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVegTypeFilter(opt.id)}
                className={`min-h-[36px] rounded-lg border px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setJainOnly((v) => !v)}
            className={`min-h-[36px] rounded-lg border px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              jainOnly
                ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
            }`}
          >
            Jain-friendly
          </button>

          <button
            type="button"
            onClick={() => setApplyProfileDiet((v) => !v)}
            className={`min-h-[36px] rounded-lg border px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              applyProfileDiet
                ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
            }`}
          >
            Match diet profile
          </button>
        </div>

        {/* Always-available allergen exclusion row */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="mr-1 text-xs font-semibold text-[var(--color-ink-subtle)]">
            Exclude allergens:
          </span>

          {profile.allergies.length > 0 && (
            <button
              type="button"
              onClick={() => setRespectProfileAllergies((v) => !v)}
              className={`min-h-[32px] rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                respectProfileAllergies
                  ? 'border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              Profile ({profile.allergies.map(getAllergenLabel).join(', ')})
            </button>
          )}

          {CANONICAL_ALLERGENS.map((code) => {
            const fromProfile = respectProfileAllergies && profile.allergies.includes(code);
            const selected = extraExcludedAllergens.includes(code) || fromProfile;
            return (
              <button
                key={code}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  if (fromProfile && !extraExcludedAllergens.includes(code)) {
                    setRespectProfileAllergies(false);
                    setExtraExcludedAllergens((prev) =>
                      Array.from(
                        new Set([...prev, ...profile.allergies.filter((a) => a !== code)])
                      )
                    );
                  } else {
                    toggleExtraAllergen(code);
                  }
                }}
                className={`min-h-[32px] rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-muted)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)]'
                }`}
              >
                {selected ? `No ${getAllergenLabel(code)}` : getAllergenLabel(code)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cuisine filter row */}
      <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-2">
        {['All', ...ALL_CUISINES].map((c) => {
          const active = cuisine === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setCuisine(c)}
              className={`min-h-[36px] rounded-lg px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--color-ink)] text-white'
                  : 'bg-[var(--color-surface-muted)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              {c === 'All' ? 'All cuisines' : c}
            </button>
          );
        })}
      </div>

      {/* Selected Restaurant Banner */}
      {selectedRestaurant && (
        <div className="mt-8 rounded-2xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--color-ink-subtle)] tabular-nums">
                <span className="font-semibold text-[var(--color-ink)]">
                  {selectedRestaurant.id}
                </span>
                <span aria-hidden="true">·</span>
                <span>{selectedRestaurant.cuisine}</span>
                <span aria-hidden="true">·</span>
                <span>{getPriceBandLabel(selectedRestaurant.price_band)}</span>
                <span aria-hidden="true">·</span>
                <span>★ {selectedRestaurant.rating.toFixed(1)}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-semibold ${
                    selectedRestaurant.is_open
                      ? 'text-[var(--color-accent)]'
                      : 'text-[var(--color-danger)]'
                  }`}
                >
                  {selectedRestaurant.is_open ? 'Open now' : 'Currently closed'}
                </span>
              </div>
              <h2 className="mt-1.5 font-display text-2xl font-bold text-[var(--color-ink)]">
                {selectedRestaurant.name}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                {selectedRestaurant.description}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-ink-subtle)] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {selectedRestaurant.city} ({selectedRestaurant.lat.toFixed(4)},{' '}
                  {selectedRestaurant.lng.toFixed(4)})
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {selectedRestaurant.open_hours}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectRestaurant(null)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--color-line)] px-3.5 text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All restaurants</span>
            </button>
          </div>
        </div>
      )}

      {/* Restaurants Grid */}
      <section className="mt-10" aria-labelledby="restaurants-heading">
        <div className="flex items-baseline justify-between gap-4">
          <h2
            id="restaurants-heading"
            className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] tabular-nums"
          >
            Kitchens ({filteredRestaurants.length})
          </h2>
          {!openOnly && (
            <span className="text-xs text-[var(--color-ink-subtle)]">
              Including closed restaurants
            </span>
          )}
        </div>

        {displayedRestaurants.length > 0 ? (
          <>
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {displayedRestaurants.map((restaurant) => (
                <RestaurantCard
                  key={restaurant.id}
                  restaurant={restaurant}
                  selected={selectedRestaurantId === restaurant.id}
                  onSelect={(id) => {
                    onSelectRestaurant(selectedRestaurantId === id ? null : id);
                    if (selectedRestaurantId !== id) {
                      window.setTimeout(() => {
                        document
                          .getElementById('menu-section')
                          ?.scrollIntoView({ behavior: 'smooth' });
                      }, 80);
                    }
                  }}
                />
              ))}
            </div>

            {filteredRestaurants.length > visibleRestaurants && (
              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleRestaurants((n) => n + RESTAURANTS_PAGE_SIZE)}
                  className="min-h-[42px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-2.5 text-sm font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] tabular-nums"
                >
                  Show more kitchens ({filteredRestaurants.length - visibleRestaurants} remaining)
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="mt-6 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-sm text-[var(--color-ink-muted)]">
            No restaurants match your current filters.
          </p>
        )}
      </section>

      {/* Food Menu Section */}
      <section id="menu-section" className="mt-16" aria-labelledby="menu-heading">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
          <h2
            id="menu-heading"
            className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] tabular-nums"
          >
            {selectedRestaurant ? `${selectedRestaurant.name} menu` : 'Dataset dishes'} (
            {filteredDishes.length.toLocaleString('en-IN')})
          </h2>
          <p className="text-xs text-[var(--color-ink-subtle)]">
            {selectedRestaurant
              ? `${selectedRestaurant.is_open ? 'Open' : 'Closed'} · Prices in ₹ before GST and delivery`
              : `Showing ${Math.min(displayedDishes.length, filteredDishes.length)} of ${filteredDishes.length.toLocaleString('en-IN')} · Prices in ₹`}
          </p>
        </div>

        {displayedDishes.length > 0 ? (
          <>
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {displayedDishes.map((item) => (
                <DishCard
                  key={item.id}
                  item={item}
                  quantity={getQuantity(item.id)}
                  userAllergies={Array.from(
                    new Set([...profile.allergies, ...activeExcludedAllergens])
                  )}
                  onAdd={onAdd}
                  onDecrement={onDecrement}
                />
              ))}
            </div>

            {!selectedRestaurantId && filteredDishes.length > visibleDishes && (
              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleDishes((n) => n + DISHES_PAGE_SIZE)}
                  className="min-h-[42px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-2.5 text-sm font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] tabular-nums"
                >
                  Load more dishes ({(filteredDishes.length - visibleDishes).toLocaleString('en-IN')}{' '}
                  remaining)
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="mt-6 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
            <p className="font-display text-lg font-semibold text-[var(--color-ink)]">
              No dishes match these filters
            </p>
            <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
              Try clearing a price, spice, prep time, diet, or allergen filter to view more dishes.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-accent-hover)]"
            >
              Reset all filters
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

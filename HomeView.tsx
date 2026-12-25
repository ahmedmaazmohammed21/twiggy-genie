import { ArrowRight, MessageSquareText, ShieldCheck, Store, MapPin } from 'lucide-react';
import { DATASET_STATS, HERO_IMAGE } from '../data/mockData';
import type { AppView, MenuItem, Restaurant, UserProfile } from '../types/domain';
import {
  findAllergenConflicts,
  getAllergenLabel,
  getDietPreferenceLabel,
  matchesDietPreference,
} from '../lib/format';
import { RestaurantCard } from './RestaurantCard';
import { DishCard } from './DishCard';

interface HomeViewProps {
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  profile: UserProfile;
  getQuantity: (menuItemId: string) => number;
  onAdd: (item: MenuItem) => void;
  onDecrement: (menuItemId: string) => void;
  onNavigate: (view: AppView) => void;
  onSelectRestaurant: (restaurantId: string) => void;
}

export function HomeView({
  restaurants,
  menuItems,
  profile,
  getQuantity,
  onAdd,
  onDecrement,
  onNavigate,
  onSelectRestaurant,
}: HomeViewProps) {
  const openInCity = restaurants.filter((r) => r.is_open && r.city === profile.city);
  const featuredRestaurants = (openInCity.length >= 3 ? openInCity : restaurants.filter((r) => r.is_open))
    .slice()
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 3);

  const safeOpenDishes = menuItems.filter(
    (item) =>
      item.restaurantIsOpen &&
      matchesDietPreference(item, profile.dietPreference) &&
      findAllergenConflicts(item, profile.allergies).length === 0
  );
  const cityDishes = safeOpenDishes.filter((d) => d.restaurantCity === profile.city);
  const signatureDishes = (cityDishes.length >= 6 ? cityDishes : safeOpenDishes)
    .slice()
    .sort((a, b) => b.rating - a.rating || a.price - b.price)
    .slice(0, 6);

  return (
    <div>
      {/* Section 1: Editorial Split Hero */}
      <section className="mx-auto max-w-7xl px-4 pt-10 pb-12 sm:px-6 lg:px-8 lg:pt-14">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-center lg:col-span-5">
            <p className="text-sm font-medium text-[var(--color-accent)]">
              Official Dataset · {DATASET_STATS.restaurantCount} Kitchens &amp;{' '}
              {DATASET_STATS.dishCount.toLocaleString('en-IN')} Dishes
            </p>
            <h1 className="mt-3 font-display text-4xl font-bold leading-[1.08] tracking-tight text-[var(--color-ink)] sm:text-5xl">
              Thoughtful Indian food, guided by your taste.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-[var(--color-ink-muted)]">
              Explore {DATASET_STATS.restaurantCount} restaurants across 6 Indian cities, check
              live open/closed availability, and browse{' '}
              {DATASET_STATS.dishCount.toLocaleString('en-IN')} real dataset dishes priced in Indian
              Rupees (₹).
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('discover')}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-[var(--color-accent)] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] whitespace-nowrap shrink-0"
              >
                <span>Browse menu</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('genie')}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-3 text-sm font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)] whitespace-nowrap shrink-0"
              >
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                <span>Ask Twiggy Genie</span>
              </button>
            </div>

            <p className="mt-5 text-xs text-[var(--color-ink-subtle)]">
              Connected to the Twiggy Genie FastAPI + MCP architecture. Sign in under Profile for
              server-verified ordering, cart sync, and live Genie AI chat.
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="relative h-full min-h-[280px] overflow-hidden rounded-2xl bg-[var(--color-surface-muted)] sm:min-h-[380px]">
              <img
                src={HERO_IMAGE}
                alt="Spread of Hyderabadi biryani, butter chicken, garlic naan, masala dosa, and chutneys on a limestone table"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Full-width 4-column summary strip below hero */}
        <div className="mt-10 grid grid-cols-1 gap-6 border-y border-[var(--color-line)] py-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--color-ink)]">{profile.city}</p>
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                Active dataset city (6 cities)
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Store className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--color-ink)] tabular-nums">
                {DATASET_STATS.openRestaurantCount} open · {DATASET_STATS.closedRestaurantCount} closed
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                {DATASET_STATS.dishCount.toLocaleString('en-IN')} dishes across{' '}
                {DATASET_STATS.restaurantCount} kitchens
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                {getDietPreferenceLabel(profile.dietPreference)}
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                {profile.allergies.length > 0
                  ? `Flagging ${profile.allergies.map(getAllergenLabel).join(', ')}`
                  : 'No allergies flagged'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <MessageSquareText className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                {DATASET_STATS.intentCount} sample intents
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                Loaded from official intents.json
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Featured Open Restaurants */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
              Top open restaurants in {profile.city}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--color-ink-muted)]">
              Highest-rated open kitchens from the official dataset with preserved IDs and hours.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('discover')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-accent)] hover:underline whitespace-nowrap shrink-0"
          >
            <span>See all {restaurants.length} restaurants</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {featuredRestaurants.map((restaurant) => (
            <RestaurantCard
              key={restaurant.id}
              restaurant={restaurant}
              onSelect={onSelectRestaurant}
            />
          ))}
        </div>
      </section>

      {/* Section 3: Suitable Open Dishes Preview */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
              Suitable dishes for your profile
            </h2>
            <p className="mt-1.5 text-sm text-[var(--color-ink-muted)]">
              Filtered from open kitchens in {profile.city} to match{' '}
              {getDietPreferenceLabel(profile.dietPreference)}
              {profile.allergies.length > 0
                ? ` and avoid ${profile.allergies.map(getAllergenLabel).join(', ')}`
                : ''}
              .
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('discover')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-accent)] hover:underline whitespace-nowrap shrink-0"
          >
            <span>Explore full menu ({menuItems.length.toLocaleString('en-IN')})</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {signatureDishes.map((item) => (
            <DishCard
              key={item.id}
              item={item}
              quantity={getQuantity(item.id)}
              userAllergies={profile.allergies}
              onAdd={onAdd}
              onDecrement={onDecrement}
            />
          ))}
        </div>
      </section>

      {/* Section 4: Calm Genie Assistant Band */}
      <section className="mx-auto max-w-7xl px-4 pt-8 pb-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-8 md:flex-row md:items-center md:justify-between md:p-12">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
              Test all {DATASET_STATS.intentCount} customer intents
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--color-ink-muted)]">
              Try dietary limits, allergen conflicts, high-value confirmation checks, vague queries,
              and availability rules against the full competition dataset.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('genie')}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[var(--color-accent)] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] whitespace-nowrap shrink-0"
          >
            <MessageSquareText className="h-4 w-4" aria-hidden="true" />
            <span>Open Genie chat</span>
          </button>
        </div>
      </section>
    </div>
  );
}

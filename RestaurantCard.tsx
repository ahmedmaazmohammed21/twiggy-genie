import { ArrowRight, Star } from 'lucide-react';
import type { Restaurant } from '../types/domain';
import { getPriceBandLabel } from '../lib/format';
import { DishVisual } from './DishVisual';

interface RestaurantCardProps {
  restaurant: Restaurant;
  selected?: boolean;
  onSelect: (restaurantId: string) => void;
}

export function RestaurantCard({
  restaurant,
  selected = false,
  onSelect,
}: RestaurantCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(restaurant.id)}
      className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] ${
        selected
          ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]/35'
          : 'border-[var(--color-line)] bg-[var(--color-surface)]'
      }`}
    >
      <DishVisual
        imageUrl={restaurant.imageUrl}
        alt={restaurant.name}
        category={`${restaurant.id} · ${restaurant.cuisine}`}
        subtitle={`${restaurant.city} · ${restaurant.open_hours}`}
        tone={restaurant.cuisine === 'Chinese' || restaurant.cuisine === 'Seafood' ? 'slate' : 'forest'}
        className="aspect-[4/3] w-full"
      />

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-ink-subtle)]">
          <span className="truncate">
            {restaurant.id} · {restaurant.cuisine}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--color-ink)] tabular-nums shrink-0">
            <Star className="h-3.5 w-3.5 fill-[var(--color-saffron)] text-[var(--color-saffron)]" aria-hidden="true" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>

        <h3 className="mt-2 font-display text-xl font-semibold leading-snug text-[var(--color-ink)]">
          {restaurant.name}
        </h3>

        {/* Always rendered strictly as plain escaped text */}
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[var(--color-ink-muted)]">
          {restaurant.description}
        </p>

        <div className="mt-auto pt-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-ink-muted)] tabular-nums">
            <span>{restaurant.city}</span>
            <span aria-hidden="true">·</span>
            <span>{getPriceBandLabel(restaurant.price_band)}</span>
            <span aria-hidden="true">·</span>
            <span>{restaurant.open_hours}</span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-semibold ${
                restaurant.is_open ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'
              }`}
            >
              {restaurant.is_open ? 'Open' : 'Closed'}
            </span>
            {typeof restaurant.estimated_delivery_minutes === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span>~{restaurant.estimated_delivery_minutes} min ETA</span>
              </>
            )}
            {typeof restaurant.distance_km === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span>{restaurant.distance_km.toFixed(1)} km</span>
              </>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-[var(--color-line)] pt-3 text-sm font-semibold text-[var(--color-accent)]">
            <span>{selected ? 'Showing menu' : 'View menu (25 dishes)'}</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </div>
        </div>
      </div>
    </button>
  );
}

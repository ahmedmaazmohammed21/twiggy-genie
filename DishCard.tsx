import { Minus, Plus, AlertTriangle, Clock } from 'lucide-react';
import type { MenuItem } from '../types/domain';
import {
  findAllergenConflicts,
  formatInr,
  getAllergenLabel,
  getSpiceLabel,
} from '../lib/format';
import { DietMark } from './DietMark';
import { DishVisual } from './DishVisual';

interface DishCardProps {
  item: MenuItem;
  quantity: number;
  userAllergies: string[];
  onAdd: (item: MenuItem) => void;
  onDecrement: (menuItemId: string) => void;
}

export function DishCard({
  item,
  quantity,
  userAllergies,
  onAdd,
  onDecrement,
}: DishCardProps) {
  const conflicts = findAllergenConflicts(item, userAllergies);
  const isClosed = !item.restaurantIsOpen;

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-xl border bg-[var(--color-surface)] transition-transform duration-200 ease-out hover:-translate-y-0.5 ${
        isClosed ? 'border-[var(--color-line)] opacity-85' : 'border-[var(--color-line)]'
      }`}
    >
      <DishVisual
        imageUrl={item.imageUrl}
        alt={item.name}
        category={`${item.id} · ${item.restaurantCuisine}`}
        subtitle={`${item.restaurantName} · ${item.restaurantCity}`}
        tone={item.cardTone}
        className="aspect-[4/3] w-full"
      />

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-ink-subtle)]">
          <span className="truncate">
            {item.restaurantName} · {item.restaurantCity}
          </span>
          <DietMark diet={item.veg_type} />
        </div>

        <h3 className="mt-2 font-display text-lg font-semibold leading-snug text-[var(--color-ink)]">
          {item.name}
        </h3>

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-ink-subtle)]">
          <span className="tabular-nums font-medium text-[var(--color-ink)]">
            ★ {item.rating.toFixed(1)}
          </span>
          <span aria-hidden="true">·</span>
          <span>{getSpiceLabel(item.spice_level)}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{item.prep_minutes} min</span>
          {item.jain_friendly && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[var(--color-accent)]">Jain-friendly</span>
            </>
          )}
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[var(--color-ink-muted)]">
          {item.allergens.length > 0
            ? `Allergens: ${item.allergens.map(getAllergenLabel).join(', ')}`
            : 'Allergens: None listed'}
        </p>

        {isClosed && (
          <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-[var(--color-surface-muted)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink-muted)]">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Restaurant currently closed ({item.restaurantOpenHours})</span>
          </div>
        )}

        {conflicts.length > 0 && (
          <div className="mt-3 flex items-start gap-1.5 rounded-lg bg-[var(--color-danger-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-danger)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Contains {conflicts.map(getAllergenLabel).join(', ')} (listed on your profile)
            </span>
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className="font-display text-lg font-semibold text-[var(--color-ink)] tabular-nums">
            {formatInr(item.price)}
          </span>

          {isClosed ? (
            <button
              type="button"
              disabled
              className="inline-flex min-h-[40px] cursor-not-allowed items-center rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--color-ink-subtle)] whitespace-nowrap shrink-0"
            >
              Closed
            </button>
          ) : quantity > 0 ? (
            <div className="inline-flex h-10 items-center rounded-lg border border-[var(--color-accent)] bg-[var(--color-accent-soft)]">
              <button
                type="button"
                onClick={() => onDecrement(item.id)}
                aria-label={`Remove one ${item.name}`}
                className="flex h-full w-9 items-center justify-center text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10 transition-colors rounded-l-lg"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="min-w-[26px] text-center text-sm font-semibold text-[var(--color-accent)] tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => onAdd(item)}
                aria-label={`Add one more ${item.name}`}
                className="flex h-full w-9 items-center justify-center text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10 transition-colors rounded-r-lg"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAdd(item)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-sm font-semibold text-[var(--color-accent)] transition-colors hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-soft)] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

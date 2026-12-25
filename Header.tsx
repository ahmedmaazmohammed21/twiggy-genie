import { ShoppingBag } from 'lucide-react';
import type { AppView } from '../types/domain';
import { formatInr } from '../lib/format';
import { LogoMark } from './Logo';

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  cartCount: number;
  cartSubtotal: number;
  onOpenCart: () => void;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'genie', label: 'Genie' },
  { id: 'discover', label: 'Restaurants' },
  { id: 'profile', label: 'Profile' },
  { id: 'orders', label: 'Orders' },
];

export function Header({
  activeView,
  onNavigate,
  cartCount,
  cartSubtotal,
  onOpenCart,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--color-line)] bg-[var(--color-surface)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand mark and single-line wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-accent)] rounded-md"
        >
          <LogoMark className="h-8 w-8 shrink-0" />
          <span className="font-display text-xl font-bold tracking-tight text-[var(--color-ink)]">
            Twiggy Genie
          </span>
        </button>

        {/* Zone 2: Clean single-line typography navigation */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-accent)] rounded-sm ${
                  active
                    ? 'text-[var(--color-ink)]'
                    : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[var(--color-accent)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          >
            <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {cartCount > 0 ? `Cart (${cartCount}) · ${formatInr(cartSubtotal)}` : 'Cart'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}

/**
 * Compact mobile navigation bar (56px height) keeping combined sticky chrome under 15% of viewport.
 */
export function MobileBottomNav({
  activeView,
  onNavigate,
}: {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-[var(--color-line)] bg-[var(--color-surface)] px-2 md:hidden"
    >
      {NAV_ITEMS.map((item) => {
        const active = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className={`flex min-h-[44px] items-center px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              active
                ? 'text-[var(--color-accent)] underline decoration-2 underline-offset-8'
                : 'text-[var(--color-ink-muted)]'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}

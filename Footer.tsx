import type { AppView } from '../types/domain';
import { ALL_CITIES, DATASET_STATS } from '../data/mockData';
import { LogoMark } from './Logo';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="mt-20 border-t border-[var(--color-line)] bg-[var(--color-surface)] pb-20 md:pb-0">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md">
            <div className="flex items-center gap-2.5">
              <LogoMark className="h-7 w-7 shrink-0" />
              <span className="font-display text-lg font-bold tracking-tight text-[var(--color-ink)]">
                Twiggy Genie
              </span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--color-ink-muted)]">
              Full-stack AI food delivery platform built on the official competition dataset (
              {DATASET_STATS.restaurantCount} restaurants,{' '}
              {DATASET_STATS.dishCount.toLocaleString('en-IN')} dishes, and{' '}
              {DATASET_STATS.intentCount} sample customer intents) with a Python FastAPI backend,
              remote Streamable HTTP /mcp server, and server-side safety guardrails.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm font-medium text-[var(--color-ink-muted)]">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="hover:text-[var(--color-ink)] transition-colors whitespace-nowrap"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onNavigate('genie')}
              className="hover:text-[var(--color-ink)] transition-colors whitespace-nowrap"
            >
              Genie Assistant
            </button>
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="hover:text-[var(--color-ink)] transition-colors whitespace-nowrap"
            >
              Restaurants & Menu
            </button>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="hover:text-[var(--color-ink)] transition-colors whitespace-nowrap"
            >
              Dietary Profile
            </button>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="hover:text-[var(--color-ink)] transition-colors whitespace-nowrap"
            >
              Order Tracking
            </button>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-[var(--color-line)] pt-6 text-xs text-[var(--color-ink-subtle)] sm:flex-row sm:items-center sm:justify-between">
          <p>Twiggy Genie · Official Competition Dataset Integration</p>
          <p>
            {ALL_CITIES.join(' · ')} · Prices in INR (₹)
          </p>
        </div>
      </div>
    </footer>
  );
}

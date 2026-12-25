import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import type { MenuItem } from '../types/domain';

interface DishVisualProps {
  imageUrl?: string;
  alt: string;
  category?: string;
  subtitle?: string;
  tone?: MenuItem['cardTone'];
  className?: string;
}

const TONE_MAP: Record<NonNullable<MenuItem['cardTone']>, { bg: string; text: string; rule: string }> = {
  forest: { bg: 'bg-[#E9F1EC]', text: 'text-[#0F5132]', rule: 'border-[#C9DED1]' },
  amber: { bg: 'bg-[#F5EFE6]', text: 'text-[#7C4A12]', rule: 'border-[#E6D7C3]' },
  slate: { bg: 'bg-[#EDF1F2]', text: 'text-[#28363B]', rule: 'border-[#D4DCE0]' },
  stone: { bg: 'bg-[#F1F1EE]', text: 'text-[#3F433E]', rule: 'border-[#DFDFDA]' },
};

/**
 * Resilient media frame for dishes and restaurants.
 * Falls back cleanly to a calm editorial typographic plate when no dataset photo exists
 * or when an asset fails to load.
 */
export function DishVisual({
  imageUrl,
  alt,
  category,
  subtitle,
  tone = 'stone',
  className = 'aspect-[4/3] w-full',
}: DishVisualProps) {
  const [errored, setErrored] = useState(false);

  if (imageUrl && !errored) {
    return (
      <div className={`relative overflow-hidden bg-[var(--color-surface-muted)] ${className}`}>
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setErrored(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  const palette = TONE_MAP[tone];
  return (
    <div
      className={`relative flex flex-col justify-between p-5 overflow-hidden border-b ${palette.bg} ${palette.text} ${palette.rule} ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium tracking-wide opacity-80">
          {category ?? 'Official dataset'}
        </span>
        <UtensilsCrossed className="w-4 h-4 shrink-0 opacity-50" aria-hidden="true" />
      </div>
      <div>
        <p className="font-display text-lg font-semibold leading-snug tracking-tight max-w-[18ch]">
          {alt}
        </p>
        {subtitle && (
          <p className="mt-1 text-xs opacity-70">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

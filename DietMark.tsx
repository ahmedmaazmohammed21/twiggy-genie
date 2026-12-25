import type { VegType } from '../types/domain';
import { getVegTypeLabel } from '../lib/format';

interface DietMarkProps {
  diet: VegType | 'non-veg';
  showLabel?: boolean;
}

/**
 * Standard Indian FSSAI-style dietary indicator paired with an explicit text label
 * so state is never communicated by hue alone.
 */
export function DietMark({ diet, showLabel = true }: DietMarkProps) {
  const normalized: VegType = diet === 'non-veg' ? 'nonveg' : diet;
  const color =
    normalized === 'veg' ? '#166534' : normalized === 'egg' ? '#B45309' : '#991B1B';
  const label = getVegTypeLabel(normalized);

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-ink-muted)] whitespace-nowrap shrink-0">
      <svg
        width="13"
        height="13"
        viewBox="0 0 14 14"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect x="1" y="1" width="12" height="12" rx="2.5" stroke={color} strokeWidth="1.5" />
        {normalized === 'nonveg' ? (
          <path d="M7 3.7L10.3 9.7H3.7L7 3.7Z" fill={color} />
        ) : (
          <circle cx="7" cy="7" r="3" fill={color} />
        )}
      </svg>
      {showLabel && <span>{label}</span>}
    </span>
  );
}

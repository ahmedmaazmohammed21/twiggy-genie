import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CartItem, MenuItem, PreviewOrderResult, UserProfile } from '../types/domain';
import {
  findAllergenConflicts,
  formatInr,
  getAllergenLabel,
  getCartTotals,
} from '../lib/format';
import { isBackendConfigured } from '../services/api';
import { DietMark } from './DietMark';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  profile: UserProfile;
  isAuthenticated: boolean;
  pendingPreview: PreviewOrderResult | null;
  onIncrement: (item: MenuItem) => void;
  onDecrement: (menuItemId: string) => void;
  onRemove: (menuItemId: string) => void;
  onClear: () => void;
  onPreviewOrder: (deliveryAddress?: string) => Promise<void>;
  onConfirmOrder: (confirmationId: string, confirmHighValue: boolean) => Promise<void>;
  onDismissPreview: () => void;
  onGoToProfile: () => void;
}

export function CartDrawer({
  isOpen,
  onClose,
  items,
  profile,
  isAuthenticated,
  pendingPreview,
  onIncrement,
  onDecrement,
  onRemove,
  onClear,
  onPreviewOrder,
  onConfirmOrder,
  onDismissPreview,
  onGoToProfile,
}: CartDrawerProps) {
  const [confirmHighValue, setConfirmHighValue] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setConfirmHighValue(false);
    setErrorMsg(null);
  }, [pendingPreview?.confirmation_id, isOpen]);

  if (!isOpen) return null;

  const backendReady = isBackendConfigured();
  const subtotal = items.reduce((sum, entry) => sum + entry.item.price * entry.quantity, 0);
  const bill = pendingPreview
    ? {
        subtotal: pendingPreview.cart.subtotal_inr,
        deliveryFee: pendingPreview.cart.delivery_fee_inr,
        platformFee: pendingPreview.cart.platform_fee_inr,
        gst: pendingPreview.cart.gst_inr,
        grandTotal: pendingPreview.cart.total_inr,
        freeDeliveryThreshold: 499,
        remainingForFreeDelivery: Math.max(0, 499 - pendingPreview.cart.subtotal_inr),
      }
    : getCartTotals(subtotal);

  const activeAddress =
    profile.addresses.find((a) => a.id === profile.activeAddressId) ?? profile.addresses[0];
  const addressString = activeAddress
    ? `${activeAddress.line1}, ${activeAddress.neighborhood}, ${activeAddress.city} ${activeAddress.pincode}`
        .replace(/^,\s*/, '')
        .trim()
    : profile.city;

  const progressPct = Math.min(100, Math.round((subtotal / bill.freeDeliveryThreshold) * 100));

  const allergenWarnings = items
    .map((entry) => ({
      name: entry.item.name,
      conflicts: findAllergenConflicts(entry.item, profile.allergies),
    }))
    .filter((entry) => entry.conflicts.length > 0);

  const closedItems = items.filter((entry) => !entry.item.restaurantIsOpen);
  const isHighValue = bill.grandTotal > 2000;
  const canCheckout = backendReady && isAuthenticated && closedItems.length === 0 && allergenWarnings.length === 0;

  const handlePreviewClick = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onPreviewOrder(addressString);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to preview order.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmClick = async () => {
    if (!pendingPreview) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await onConfirmOrder(pendingPreview.confirmation_id, confirmHighValue);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Order placement failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping cart"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close cart"
        onClick={onClose}
        className="fixed inset-0 bg-black/40 backdrop-blur-[1px] transition-opacity"
      />

      {/* Drawer panel */}
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-[var(--color-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--color-line)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-[var(--color-accent)]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
              Your cart
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="text-xs font-medium text-[var(--color-ink-subtle)] hover:text-[var(--color-danger)]"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cart drawer"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Cart content */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-surface-muted)] text-[var(--color-ink-subtle)]">
                <ShoppingBag className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-[var(--color-ink)]">
                Your cart is empty
              </h3>
              <p className="mt-1.5 max-w-xs text-sm text-[var(--color-ink-muted)]">
                {backendReady && !isAuthenticated
                  ? 'Sign in under Profile first, then add dishes from open kitchens or Twiggy Genie.'
                  : 'Add dishes from open kitchens or ask Twiggy Genie for recommendations.'}
              </p>
              <button
                type="button"
                onClick={backendReady && !isAuthenticated ? onGoToProfile : onClose}
                className="mt-5 rounded-lg bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--color-accent-hover)]"
              >
                {backendReady && !isAuthenticated ? 'Sign in' : 'Browse dishes'}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Free delivery threshold */}
              <div className="rounded-xl bg-[var(--color-surface-muted)] p-3.5">
                <p className="text-xs font-medium text-[var(--color-ink)]">
                  {bill.remainingForFreeDelivery > 0
                    ? `Add ${formatInr(bill.remainingForFreeDelivery)} more for free delivery`
                    : 'Free delivery unlocked on this order'}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-line)]">
                  <div
                    className="h-full rounded-full bg-[var(--color-accent)] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Closed kitchen warning */}
              {closedItems.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl bg-[var(--color-danger-soft)] p-3.5 text-xs text-[var(--color-danger)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Unavailable kitchen</p>
                    <p className="mt-0.5 leading-relaxed">
                      Remove closed-restaurant items ({closedItems.map((c) => c.item.name).join(', ')})
                      before previewing an order.
                    </p>
                  </div>
                </div>
              )}

              {/* Allergen warning */}
              {allergenWarnings.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl bg-[var(--color-danger-soft)] p-3.5 text-xs text-[var(--color-danger)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Allergy check blocked</p>
                    <p className="mt-0.5 leading-relaxed">
                      {allergenWarnings
                        .map((w) => `${w.name} (${w.conflicts.map(getAllergenLabel).join(', ')})`)
                        .join(' · ')}{' '}
                      conflicts with your saved profile allergies.
                    </p>
                  </div>
                </div>
              )}

              {/* High value warning (> ₹2,000) */}
              {isHighValue && (
                <div className="rounded-xl border border-[var(--color-saffron)] bg-[#FEF9EC] p-3.5 text-xs text-[#7C4A12]">
                  <p className="font-semibold">High-value confirmation required</p>
                  <p className="mt-0.5 leading-relaxed">
                    This cart exceeds ₹2,000 ({formatInr(bill.grandTotal)}). Explicit confirmation is
                    enforced by the backend before placing the order.
                  </p>
                </div>
              )}

              {/* Server Preview Confirmation Box */}
              {pendingPreview && (
                <div className="rounded-xl border border-[var(--color-accent)] bg-[var(--color-accent-soft)] p-4 text-xs text-[var(--color-ink)]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--color-accent)]">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Server order preview ready</span>
                    </div>
                    <button
                      type="button"
                      onClick={onDismissPreview}
                      className="text-[var(--color-ink-subtle)] hover:text-[var(--color-ink)]"
                    >
                      Edit cart
                    </button>
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-[var(--color-ink-muted)] break-all">
                    confirmation_id: {pendingPreview.confirmation_id}
                  </p>
                  <p className="mt-1 text-[var(--color-ink-muted)]">
                    Expires: {new Date(pendingPreview.expires_at).toLocaleTimeString('en-IN')} · ETA{' '}
                    {pendingPreview.cart.estimated_delivery_minutes} mins
                  </p>
                  {pendingPreview.requires_high_value_confirm && (
                    <label className="mt-3 flex items-start gap-2 font-medium text-[#7C4A12]">
                      <input
                        type="checkbox"
                        checked={confirmHighValue}
                        onChange={(e) => setConfirmHighValue(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I explicitly confirm placing this high-value order of{' '}
                        {formatInr(pendingPreview.cart.total_inr)}.
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* Item list */}
              <ul className="divide-y divide-[var(--color-line)]">
                {items.map(({ item, quantity }) => (
                  <li key={item.id} className="flex items-start justify-between gap-4 py-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <DietMark diet={item.veg_type} showLabel={false} />
                        <span className="truncate text-xs text-[var(--color-ink-subtle)]">
                          {item.id} · {item.restaurantName}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-sm font-semibold text-[var(--color-ink)]">
                        {item.name}
                      </h3>
                      <p className="mt-0.5 text-sm font-medium text-[var(--color-ink-muted)] tabular-nums">
                        {formatInr(item.price)} each
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <span className="text-sm font-semibold text-[var(--color-ink)] tabular-nums">
                        {formatInr(item.price * quantity)}
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="inline-flex h-8 items-center rounded-md border border-[var(--color-line)] bg-[var(--color-surface)]">
                          <button
                            type="button"
                            onClick={() => onDecrement(item.id)}
                            aria-label={`Decrease quantity of ${item.name}`}
                            className="flex h-full w-7 items-center justify-center text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[22px] text-center text-xs font-semibold tabular-nums">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            disabled={!item.restaurantIsOpen}
                            onClick={() => onIncrement(item)}
                            aria-label={`Increase quantity of ${item.name}`}
                            className="flex h-full w-7 items-center justify-center text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemove(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="p-1 text-[var(--color-ink-subtle)] hover:text-[var(--color-danger)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Delivery destination */}
              <div className="rounded-xl border border-[var(--color-line)] p-3.5 text-xs">
                <p className="font-semibold text-[var(--color-ink)]">
                  Delivering to {activeAddress?.label ?? profile.city}
                </p>
                <p className="mt-0.5 text-[var(--color-ink-muted)]">{addressString}</p>
              </div>

              {/* Bill breakdown */}
              <dl className="space-y-2 border-t border-[var(--color-line)] pt-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[var(--color-ink-muted)]">Item total</dt>
                  <dd className="font-medium text-[var(--color-ink)] tabular-nums">
                    {formatInr(bill.subtotal)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--color-ink-muted)]">Delivery fee</dt>
                  <dd className="font-medium text-[var(--color-ink)] tabular-nums">
                    {bill.deliveryFee === 0 ? 'Free' : formatInr(bill.deliveryFee)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--color-ink-muted)]">Platform fee</dt>
                  <dd className="font-medium text-[var(--color-ink)] tabular-nums">
                    {formatInr(bill.platformFee)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--color-ink-muted)]">GST &amp; restaurant charges (5%)</dt>
                  <dd className="font-medium text-[var(--color-ink)] tabular-nums">
                    {formatInr(bill.gst)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[var(--color-line)] pt-3 text-base font-bold text-[var(--color-ink)]">
                  <dt>To pay</dt>
                  <dd className="tabular-nums">{formatInr(bill.grandTotal)}</dd>
                </div>
              </dl>

              {errorMsg && (
                <p className="rounded-lg bg-[var(--color-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--color-danger)]">
                  {errorMsg}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        {items.length > 0 && (
          <div className="border-t border-[var(--color-line)] bg-[var(--color-canvas)] px-6 py-4">
            {!backendReady ? (
              <p className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-center text-xs text-[var(--color-ink-muted)]">
                Backend API URL not configured (set <span className="font-mono">VITE_API_BASE_URL</span>
                ). Checkout requires the live FastAPI server — no fake orders are created.
              </p>
            ) : !isAuthenticated ? (
              <button
                type="button"
                onClick={onGoToProfile}
                className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[var(--color-ink)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent)]"
              >
                Sign in under Profile to place order
              </button>
            ) : pendingPreview ? (
              <button
                type="button"
                disabled={
                  busy ||
                  (pendingPreview.requires_high_value_confirm && !confirmHighValue)
                }
                onClick={handleConfirmClick}
                className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[var(--color-accent)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busy ? 'Placing order...' : 'Confirm & place order · '}
                {!busy && <span className="ml-1 tabular-nums">{formatInr(bill.grandTotal)}</span>}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !canCheckout}
                onClick={handlePreviewClick}
                className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[var(--color-accent)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busy ? 'Generating preview...' : 'Preview order · '}
                {!busy && <span className="ml-1 tabular-nums">{formatInr(bill.grandTotal)}</span>}
              </button>
            )}
            <p className="mt-2 text-center text-[11px] text-[var(--color-ink-subtle)]">
              Orders require an expiring server-issued confirmation_id and live safety checks.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}

import { CheckCircle2, MapPin, RotateCcw, XCircle } from 'lucide-react';
import type { OrderRecord } from '../types/domain';
import { formatInr, getOrderStatusIndex, NEXT_ORDER_STATUS, ORDER_STEPS } from '../lib/format';
import { isBackendConfigured } from '../services/api';
import { DietMark } from './DietMark';

interface OrdersViewProps {
  orders: OrderRecord[];
  isAuthenticated: boolean;
  onAdvanceStatus: (orderId: string) => Promise<void> | void;
  onCancelOrder: (orderId: string) => Promise<void> | void;
  onReorder: (order: OrderRecord) => void;
  onGoToProfile: () => void;
}

export function OrdersView({
  orders,
  isAuthenticated,
  onAdvanceStatus,
  onCancelOrder,
  onReorder,
  onGoToProfile,
}: OrdersViewProps) {
  const backendReady = isBackendConfigured();
  const activeOrders = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED'
  );
  const pastOrders = orders.filter(
    (o) => o.status === 'DELIVERED' || o.status === 'CANCELLED'
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--color-ink)] sm:text-4xl">
          Orders &amp; tracking
        </h1>
        <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
          {isAuthenticated
            ? 'Live backend orders with server-verified confirmation IDs and lifecycle tracking: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED.'
            : backendReady
              ? 'Sign in under Profile to view your confirmed orders and live status updates.'
              : 'Connect VITE_API_BASE_URL to the FastAPI backend to track and manage real orders.'}
        </p>
      </div>

      {!isAuthenticated && backendReady && (
        <div className="mt-8 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
          <p className="font-display text-lg font-semibold text-[var(--color-ink)]">
            Sign in required
          </p>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Orders are strictly isolated per authenticated user on the backend.
          </p>
          <button
            type="button"
            onClick={onGoToProfile}
            className="mt-4 inline-flex min-h-[42px] items-center rounded-lg bg-[var(--color-accent)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--color-accent-hover)]"
          >
            Go to Profile &amp; Sign in
          </button>
        </div>
      )}

      {/* Active Order Tracking */}
      <section className="mt-8 space-y-6" aria-labelledby="active-orders-heading">
        <h2
          id="active-orders-heading"
          className="font-display text-xl font-semibold text-[var(--color-ink)]"
        >
          Active orders ({activeOrders.length})
        </h2>

        {activeOrders.length === 0 ? (
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
            <p className="font-display text-lg font-semibold text-[var(--color-ink)]">
              No active orders right now
            </p>
            <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
              Add dishes to your cart, preview the order bill, and confirm to start live tracking.
            </p>
          </div>
        ) : (
          activeOrders.map((order) => {
            const currentIdx = getOrderStatusIndex(order.status);
            const nextStatus = NEXT_ORDER_STATUS[order.status];
            const canCancel = order.status !== 'DELIVERED' && order.status !== 'CANCELLED';

            return (
              <article
                key={order.id}
                className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]"
              >
                <div className="flex flex-col gap-3 border-b border-[var(--color-line)] p-6 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--color-ink-subtle)]">
                      <span className="font-semibold text-[var(--color-ink)] tabular-nums">
                        Order #{order.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{order.placedAt}</span>
                      <span aria-hidden="true">·</span>
                      <span>{order.status}</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-2xl font-bold text-[var(--color-ink)]">
                      {order.restaurantName}
                    </h3>
                    <p className="mt-0.5 text-sm font-medium text-[var(--color-accent)]">
                      {ORDER_STEPS[currentIdx]?.label ?? order.status} · {order.estimatedArrival}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {nextStatus && (
                      <button
                        type="button"
                        onClick={() => onAdvanceStatus(order.id)}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-4 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] whitespace-nowrap shrink-0"
                      >
                        Advance to {nextStatus}
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => onCancelOrder(order.id)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-4 py-2 text-xs font-semibold text-[var(--color-danger)] transition-colors hover:opacity-90 whitespace-nowrap shrink-0"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Cancel order</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 5-Step Progress Tracker */}
                <div className="px-6 py-6">
                  <ol className="grid grid-cols-2 gap-4 sm:grid-cols-5">
                    {ORDER_STEPS.map((step, index) => {
                      const done = index <= currentIdx;
                      const current = index === currentIdx;
                      return (
                        <li key={step.status} className="relative">
                          <div className="flex items-center gap-2">
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                                done
                                  ? 'bg-[var(--color-accent)] text-white'
                                  : 'bg-[var(--color-surface-muted)] text-[var(--color-ink-subtle)]'
                              }`}
                            >
                              {done ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : index + 1}
                            </span>
                            <span
                              className={`text-xs font-semibold ${
                                current
                                  ? 'text-[var(--color-accent)]'
                                  : done
                                    ? 'text-[var(--color-ink)]'
                                    : 'text-[var(--color-ink-subtle)]'
                              }`}
                            >
                              {step.label}
                            </span>
                          </div>
                          <p className="mt-1 pl-8 text-[11px] text-[var(--color-ink-muted)]">
                            {step.detail}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {/* Details split */}
                <div className="grid grid-cols-1 gap-6 border-t border-[var(--color-line)] bg-[var(--color-canvas)] p-6 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--color-ink-subtle)]">
                      Order summary
                    </p>
                    <ul className="mt-3 space-y-2">
                      {order.items.map((item, idx) => (
                        <li
                          key={`${item.menuItemId}-${idx}`}
                          className="flex items-center justify-between gap-3 text-sm"
                        >
                          <span className="flex items-center gap-2 text-[var(--color-ink)]">
                            <DietMark diet={item.diet} showLabel={false} />
                            <span>
                              {item.quantity} × {item.name}
                            </span>
                          </span>
                          <span className="font-medium text-[var(--color-ink)] tabular-nums">
                            {formatInr(item.priceInr * item.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-4 flex justify-between border-t border-[var(--color-line)] pt-3 text-sm font-bold text-[var(--color-ink)]">
                      <span>Total ({order.paymentMethod})</span>
                      <span className="tabular-nums">{formatInr(order.totalInr)}</span>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-start gap-2.5 text-sm">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-[var(--color-ink)]">Delivery address</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--color-ink-muted)]">
                          {order.deliveryAddress}
                        </p>
                      </div>
                    </div>
                    {order.confirmationId && (
                      <div className="text-xs text-[var(--color-ink-muted)]">
                        <p className="font-semibold text-[var(--color-ink)]">Confirmation ID</p>
                        <p className="mt-0.5 font-mono text-[11px] break-all">
                          {order.confirmationId}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Past Order History */}
      <section className="mt-14 space-y-4" aria-labelledby="history-heading">
        <h2
          id="history-heading"
          className="font-display text-xl font-semibold text-[var(--color-ink)]"
        >
          Order history ({pastOrders.length})
        </h2>

        {pastOrders.length === 0 ? (
          <p className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-sm text-[var(--color-ink-muted)]">
            No completed or cancelled orders yet.
          </p>
        ) : (
          pastOrders.map((order) => (
            <article
              key={order.id}
              className="flex flex-col gap-5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--color-ink-subtle)]">
                  <span className="font-semibold text-[var(--color-ink)] tabular-nums">
                    Order #{order.id}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{order.placedAt}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-medium ${
                      order.status === 'CANCELLED'
                        ? 'text-[var(--color-danger)]'
                        : 'text-[var(--color-accent)]'
                    }`}
                  >
                    {order.status}
                  </span>
                </div>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--color-ink)]">
                  {order.restaurantName}
                </h3>
                <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                  {order.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                <span className="font-display text-lg font-bold text-[var(--color-ink)] tabular-nums">
                  {formatInr(order.totalInr)}
                </span>
                <button
                  type="button"
                  onClick={() => onReorder(order)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-4 py-2 text-xs font-semibold text-[var(--color-accent)] transition-colors hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-soft)] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reorder</span>
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}

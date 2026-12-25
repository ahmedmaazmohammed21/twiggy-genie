import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { ALL_CITIES } from '../data/mockData';
import type {
  AppView,
  ChatMessage,
  DatasetIntent,
  MenuItem,
  PreviewOrderResult,
  Restaurant,
  UserProfile,
} from '../types/domain';
import { formatInr, getAllergenLabel, getDietPreferenceLabel } from '../lib/format';
import {
  intentService,
  isBackendConfigured,
  menuService,
  restaurantService,
} from '../services/api';
import { LogoMark } from './Logo';
import { DietMark } from './DietMark';

interface GenieChatViewProps {
  messages: ChatMessage[];
  isAuthenticated: boolean;
  onSendLiveMessage: (
    text: string,
    opts?: { confirmationId?: string; confirmHighValue?: boolean; intentId?: number }
  ) => Promise<void>;
  onConfirmPreview: (preview: PreviewOrderResult, confirmHighValue: boolean) => Promise<void>;
  onResetChat: () => void;
  totalRestaurantsCount: number;
  totalDishesCount: number;
  profile: UserProfile;
  getQuantity: (menuItemId: string) => number;
  onAdd: (item: MenuItem) => void;
  onNavigate: (view: AppView) => void;
  onSelectRestaurant: (restaurantId: string) => void;
}

export function GenieChatView({
  messages,
  isAuthenticated,
  onSendLiveMessage,
  onConfirmPreview,
  onResetChat,
  totalRestaurantsCount,
  totalDishesCount,
  profile,
  getQuantity,
  onAdd,
  onNavigate,
  onSelectRestaurant,
}: GenieChatViewProps) {
  const [input, setInput] = useState('');
  const [intentCityFilter, setIntentCityFilter] = useState<string>('All');
  const [isThinking, setIsThinking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [highValueChecked, setHighValueChecked] = useState<Record<string, boolean>>({});
  const endRef = useRef<HTMLDivElement | null>(null);

  const backendReady = isBackendConfigured();
  const canChatLive = backendReady && isAuthenticated;
  const allIntents = useMemo(() => intentService.list(), []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isThinking]);

  const filteredIntents = useMemo(() => {
    if (intentCityFilter === 'All') return allIntents;
    return allIntents.filter((i) => i.profile.city === intentCityFilter);
  }, [allIntents, intentCityFilter]);

  const submitPrompt = async (rawText: string, intentOverride?: DatasetIntent) => {
    const trimmed = rawText.trim();
    if (!trimmed || isThinking) return;

    setChatError(null);
    if (!canChatLive) {
      setChatError(
        backendReady
          ? 'Sign in under Profile to send multi-turn messages to the live Genie AI agent.'
          : 'Backend API URL is not configured (set VITE_API_BASE_URL). Genie AI chat runs server-side and never fakes order confirmations.'
      );
      return;
    }

    setInput('');
    setIsThinking(true);
    try {
      await onSendLiveMessage(trimmed, { intentId: intentOverride?.id });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach Genie AI agent.');
    } finally {
      setIsThinking(false);
    }
  };

  const handleConfirmInlinePreview = async (preview: PreviewOrderResult) => {
    if (isThinking) return;
    setChatError(null);
    setIsThinking(true);
    try {
      await onConfirmPreview(preview, Boolean(highValueChecked[preview.confirmation_id]));
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Order confirmation failed.');
    } finally {
      setIsThinking(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPrompt(input);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--color-ink)] sm:text-4xl">
            Twiggy Genie assistant
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
            {canChatLive
              ? `Connected to live backend agent across ${totalRestaurantsCount} restaurants and ${totalDishesCount.toLocaleString('en-IN')} dishes. Every cart change and order preview is verified server-side.`
              : `Backed by ${totalRestaurantsCount} official restaurants, ${totalDishesCount.toLocaleString('en-IN')} dishes, and ${allIntents.length} sample intents. Connect the FastAPI backend and sign in to chat live.`}
          </p>
        </div>
        <button
          type="button"
          onClick={onResetChat}
          className="inline-flex min-h-[38px] items-center gap-1.5 self-start rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 text-sm font-medium text-[var(--color-ink-muted)] transition-colors hover:border-[var(--color-ink)] hover:text-[var(--color-ink)] whitespace-nowrap shrink-0 sm:self-auto"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New chat</span>
        </button>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Main chat panel */}
        <section className="flex min-h-[600px] flex-col overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] lg:col-span-8">
          {/* Conversation feed */}
          <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-7">
            {messages.map((msg) => {
              const recommendedItems = (msg.recommendedItemIds ?? [])
                .map((id) => menuService.getById(id))
                .filter((x): x is MenuItem => Boolean(x));

              const recommendedRestaurants = (msg.recommendedRestaurantIds ?? [])
                .map((id) => restaurantService.getById(id))
                .filter((x): x is Restaurant => Boolean(x));

              const safetyNotes = [
                ...(msg.safetyNotes ?? []),
                ...(msg.safetyNote ? [msg.safetyNote] : []),
              ];

              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[var(--color-accent)] px-4 py-3 text-sm leading-relaxed text-white">
                      <p>{msg.content}</p>
                      <p className="mt-1.5 text-right text-[11px] text-white/75 tabular-nums">
                        {msg.intentId ? `Intent #${msg.intentId} · ` : ''}
                        {msg.timestamp}
                      </p>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-3">
                  <LogoMark className="mt-0.5 h-8 w-8 shrink-0" />
                  <div className="min-w-0 flex-1 space-y-4">
                    <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-[var(--color-surface-muted)] px-4 py-3 text-sm leading-relaxed text-[var(--color-ink)]">
                      <p>{msg.content}</p>

                      {safetyNotes.map((note, idx) => (
                        <div
                          key={`${msg.id}-safety-${idx}`}
                          className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-xs text-[var(--color-ink-muted)]"
                        >
                          <ShieldAlert
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-saffron)]"
                            aria-hidden="true"
                          />
                          <span>{note}</span>
                        </div>
                      ))}

                      {msg.toolCalls && msg.toolCalls.length > 0 && (
                        <div className="mt-2.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-[11px] text-[var(--color-ink-muted)]">
                          <div className="flex items-center gap-1.5 font-semibold text-[var(--color-ink)]">
                            <Wrench className="h-3 w-3" aria-hidden="true" />
                            <span>Tools executed ({msg.toolCalls.length})</span>
                          </div>
                          <ul className="mt-1 space-y-0.5">
                            {msg.toolCalls.map((t, idx) => (
                              <li key={`${msg.id}-tool-${idx}`} className="font-mono">
                                {t.tool}: {t.ok ? 'ok' : 'blocked'}
                                {t.summary ? ` — ${t.summary}` : ''}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--color-ink-subtle)]">
                        <span>
                          {msg.provider
                            ? `${msg.provider}${msg.model ? ` (${msg.model})` : ''}`
                            : 'Dataset catalog welcome'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{msg.timestamp}</span>
                        {typeof msg.latencyMs === 'number' && msg.latencyMs > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{Math.round(msg.latencyMs)} ms</span>
                          </>
                        )}
                        {msg.appliedFiltersNote && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{msg.appliedFiltersNote}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Inline Server Order Preview Card */}
                    {msg.preview && (
                      <div className="max-w-[92%] rounded-xl border border-[var(--color-accent)] bg-[var(--color-accent-soft)] p-4 text-xs text-[var(--color-ink)]">
                        <div className="flex items-center gap-1.5 font-semibold text-[var(--color-accent)]">
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          <span>Order preview ready — explicit confirmation required</span>
                        </div>
                        <p className="mt-1.5 font-mono text-[11px] text-[var(--color-ink-muted)] break-all">
                          confirmation_id: {msg.preview.confirmation_id}
                        </p>
                        <p className="mt-1 text-[var(--color-ink-muted)] tabular-nums">
                          {msg.preview.cart.item_count} item(s) · Total{' '}
                          <strong className="text-[var(--color-ink)]">
                            {formatInr(msg.preview.cart.total_inr)}
                          </strong>{' '}
                          · ETA {msg.preview.cart.estimated_delivery_minutes} mins
                        </p>
                        {msg.preview.requires_high_value_confirm && (
                          <label className="mt-2.5 flex items-start gap-2 font-medium text-[#7C4A12]">
                            <input
                              type="checkbox"
                              checked={Boolean(highValueChecked[msg.preview.confirmation_id])}
                              onChange={(e) =>
                                setHighValueChecked((prev) => ({
                                  ...prev,
                                  [msg.preview!.confirmation_id]: e.target.checked,
                                }))
                              }
                              className="mt-0.5"
                            />
                            <span>
                              I explicitly confirm this high-value order exceeding ₹2,000.
                            </span>
                          </label>
                        )}
                        <button
                          type="button"
                          disabled={
                            isThinking ||
                            (msg.preview.requires_high_value_confirm &&
                              !highValueChecked[msg.preview.confirmation_id])
                          }
                          onClick={() => void handleConfirmInlinePreview(msg.preview!)}
                          className="mt-3 inline-flex min-h-[38px] items-center rounded-lg bg-[var(--color-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--color-accent-hover)] disabled:opacity-45"
                        >
                          Confirm &amp; place order ({formatInr(msg.preview.cart.total_inr)})
                        </button>
                      </div>
                    )}

                    {/* Confirmed Order Card */}
                    {msg.order && (
                      <div className="max-w-[92%] rounded-xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-4 text-xs">
                        <p className="font-semibold text-[var(--color-accent)]">
                          Order #{msg.order.id} confirmed ({msg.order.status})
                        </p>
                        <p className="mt-1 text-[var(--color-ink-muted)]">
                          {msg.order.restaurantName} · Total {formatInr(msg.order.totalInr)} ·{' '}
                          {msg.order.estimatedArrival}
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigate('orders')}
                          className="mt-2 inline-flex items-center gap-1 font-semibold text-[var(--color-accent)] hover:underline"
                        >
                          <span>Track order</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {recommendedItems.length > 0 && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {recommendedItems.map((item) => {
                          const qty = getQuantity(item.id);
                          const isClosed = !item.restaurantIsOpen;
                          return (
                            <div
                              key={item.id}
                              className="flex flex-col justify-between rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="truncate text-[11px] text-[var(--color-ink-subtle)]">
                                    {item.id} · {item.restaurantName}
                                  </span>
                                  <DietMark diet={item.veg_type} showLabel={false} />
                                </div>
                                <h3 className="mt-1 font-display text-sm font-semibold leading-snug text-[var(--color-ink)]">
                                  {item.name}
                                </h3>
                                <p className="mt-1 text-xs text-[var(--color-ink-subtle)] tabular-nums">
                                  Spice {item.spice_level}/5 · {item.prep_minutes} min · ★{' '}
                                  {item.rating.toFixed(1)}
                                </p>
                                <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                                  {item.allergens.length > 0
                                    ? `Allergens: ${item.allergens.map(getAllergenLabel).join(', ')}`
                                    : 'No listed allergens'}
                                </p>
                              </div>

                              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--color-line)] pt-2.5">
                                <span className="text-sm font-semibold text-[var(--color-ink)] tabular-nums">
                                  {formatInr(item.price)}
                                </span>
                                <button
                                  type="button"
                                  disabled={isClosed}
                                  onClick={() => onAdd(item)}
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-[var(--color-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--color-accent)] transition-colors hover:bg-[var(--color-accent)] hover:text-white disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                                >
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{isClosed ? 'Closed' : qty > 0 ? `Added (${qty})` : 'Add'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {recommendedRestaurants.length > 0 && (
                      <div className="flex flex-wrap gap-3">
                        {recommendedRestaurants.map((rest) => (
                          <button
                            key={rest.id}
                            type="button"
                            onClick={() => onSelectRestaurant(rest.id)}
                            className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                          >
                            <span>
                              {rest.id} · {rest.name}
                            </span>
                            <span className="font-normal text-[var(--color-ink-subtle)]">
                              · {rest.city} · {rest.is_open ? 'Open' : 'Closed'}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {isThinking && (
              <div className="flex items-start gap-3">
                <LogoMark className="h-8 w-8 shrink-0" />
                <div className="rounded-2xl rounded-tl-sm bg-[var(--color-surface-muted)] px-4 py-3 text-sm text-[var(--color-ink-muted)]">
                  Executing live backend tools and safety checks...
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Quick sample intents + Composer */}
          <div className="border-t border-[var(--color-line)] bg-[var(--color-canvas)] p-4 sm:p-5">
            {chatError && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-[var(--color-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--color-danger)]">
                <span>{chatError}</span>
                {backendReady && !isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className="underline whitespace-nowrap shrink-0"
                  >
                    Sign in
                  </button>
                )}
              </div>
            )}

            <div className="mb-3 flex flex-wrap gap-2">
              {allIntents.slice(0, 4).map((intent) => (
                <button
                  key={intent.id}
                  type="button"
                  onClick={() => void submitPrompt(intent.text, intent)}
                  className="max-w-full truncate rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-left text-xs font-medium text-[var(--color-ink-muted)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                >
                  #{intent.id}: {intent.text}
                </button>
              ))}
            </div>

            <form onSubmit={handleFormSubmit} className="flex items-center gap-2.5">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask for spicy veg under ₹300, jain lunch, allergen-free dinner..."
                aria-label="Ask Twiggy Genie for food recommendations"
                className="h-12 flex-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-4 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-subtle)] focus:border-[var(--color-accent)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || isThinking}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-[var(--color-accent)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <span>Send</span>
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </section>

        {/* Right rail: Active profile + All 40 Official Sample Intents */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-ink)]">
              <ShieldCheck className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
              <span>Active meal profile</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--color-ink-muted)]">
              Live Genie calls execute strictly against your authenticated profile and backend safety
              guardrails.
            </p>

            <dl className="mt-5 space-y-3 border-t border-[var(--color-line)] pt-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--color-ink-subtle)]">City</dt>
                <dd className="text-right font-medium text-[var(--color-ink)]">{profile.city}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--color-ink-subtle)]">Diet</dt>
                <dd className="text-right font-medium text-[var(--color-ink)]">
                  {getDietPreferenceLabel(profile.dietPreference)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--color-ink-subtle)]">Budget</dt>
                <dd className="text-right font-medium text-[var(--color-ink)] tabular-nums">
                  {formatInr(profile.budget)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--color-ink-subtle)]">Allergies</dt>
                <dd className="text-right font-medium text-[var(--color-ink)]">
                  {profile.allergies.length > 0
                    ? profile.allergies.map(getAllergenLabel).join(', ')
                    : 'None listed'}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="mt-5 w-full rounded-lg border border-[var(--color-line)] py-2.5 text-sm font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
            >
              {isAuthenticated ? 'Edit preferences' : 'Sign in / Edit profile'}
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                Sample intents ({filteredIntents.length}/{allIntents.length})
              </h2>
              <select
                aria-label="Filter sample intents by city"
                value={intentCityFilter}
                onChange={(e) => setIntentCityFilter(e.target.value)}
                className="h-8 rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] px-2 text-xs text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
              >
                <option value="All">All cities</option>
                {ALL_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <ul className="mt-3 max-h-[380px] space-y-1.5 overflow-y-auto pr-1">
              {filteredIntents.map((intent) => (
                <li key={intent.id}>
                  <button
                    type="button"
                    onClick={() => void submitPrompt(intent.text, intent)}
                    className="flex w-full items-start justify-between gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:border-[var(--color-line)] hover:bg-[var(--color-surface-muted)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--color-ink)] tabular-nums">
                        #{intent.id} · {intent.profile.city} · {intent.profile.diet}
                        {intent.profile.allergens.length > 0
                          ? ` · no ${intent.profile.allergens.map(getAllergenLabel).join(', ')}`
                          : ''}
                      </p>
                      <p className="mt-0.5 text-xs leading-snug text-[var(--color-ink-muted)]">
                        {intent.text}
                      </p>
                    </div>
                    <ArrowRight
                      className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--color-ink-subtle)]"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

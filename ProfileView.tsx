import { useEffect, useState } from 'react';
import { Check, LogIn, LogOut, Plus, UserPlus, X } from 'lucide-react';
import { ALL_CITIES, CANONICAL_ALLERGENS } from '../data/mockData';
import type { DietPreference, SpicePreference, UserProfile } from '../types/domain';
import { getAllergenLabel, getDietPreferenceLabel, normalizeAllergen } from '../lib/format';
import { isBackendConfigured } from '../services/api';

interface ProfileViewProps {
  profile: UserProfile;
  isAuthenticated: boolean;
  onSaveProfile: (next: UserProfile) => Promise<void> | void;
  onLogin: (email: string, password: string) => Promise<void>;
  onSignup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    diet: DietPreference;
    allergens: string[];
    budget: number;
  }) => Promise<void>;
  onLogout: () => void;
}

const DIET_OPTIONS: { id: DietPreference; label: string; desc: string }[] = [
  { id: 'veg', label: 'Vegetarian', desc: 'Matches dishes with veg_type = "veg"' },
  { id: 'eggetarian', label: 'Eggetarian (Veg + Egg)', desc: 'Matches "veg" and "egg" dishes' },
  { id: 'jain', label: 'Jain-Friendly', desc: 'Matches veg dishes marked jain_friendly = true' },
  { id: 'nonveg', label: 'All Diets', desc: 'Includes veg, egg, and nonveg dishes' },
];

const SPICE_OPTIONS: SpicePreference[] = ['Mild', 'Medium', 'Spicy'];

export function ProfileView({
  profile,
  isAuthenticated,
  onSaveProfile,
  onLogin,
  onSignup,
  onLogout,
}: ProfileViewProps) {
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [customAllergy, setCustomAllergy] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Account auth form state
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const backendReady = isBackendConfigured();

  useEffect(() => {
    setDraft(profile);
  }, [profile]);

  const activeAddress =
    draft.addresses.find((a) => a.id === draft.activeAddressId) ?? draft.addresses[0];

  const updateActiveAddressField = (field: 'line1' | 'neighborhood' | 'pincode', value: string) => {
    setSavedNotice(false);
    setDraft((prev) => {
      const targetId = prev.activeAddressId || prev.addresses[0]?.id;
      const updated = prev.addresses.map((addr) =>
        addr.id === targetId ? { ...addr, [field]: value, city: prev.city } : addr
      );
      return { ...prev, addresses: updated };
    });
  };

  const toggleAllergy = (code: string) => {
    setSavedNotice(false);
    setDraft((prev) => {
      const exists = prev.allergies.includes(code);
      return {
        ...prev,
        allergies: exists
          ? prev.allergies.filter((a) => a !== code)
          : [...prev.allergies, code],
      };
    });
  };

  const addCustomAllergy = () => {
    const cleaned = normalizeAllergen(customAllergy);
    if (!cleaned) return;
    if (!draft.allergies.some((a) => normalizeAllergen(a) === cleaned)) {
      setDraft((prev) => ({ ...prev, allergies: [...prev.allergies, cleaned] }));
    }
    setCustomAllergy('');
    setSavedNotice(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setIsSaving(true);
    try {
      await onSaveProfile(draft);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === 'login') {
        await onLogin(authEmail.trim(), authPassword);
      } else {
        await onSignup({
          email: authEmail.trim(),
          password: authPassword,
          name: authName.trim() || draft.name || 'Twiggy Guest',
          city: draft.city,
          diet: draft.dietPreference,
          allergens: draft.allergies,
          budget: draft.budget,
        });
      }
      setAuthPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--color-ink)] sm:text-4xl">
          Profile &amp; food preferences
        </h1>
        <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
          {isAuthenticated
            ? 'Signed in to the Twiggy Genie backend. Your profile, allergens, cart, orders, and chat history are synced securely.'
            : backendReady
              ? 'Sign in or create an account to persist preferences, cart items, confirmed orders, and Genie chat turns.'
              : 'Set VITE_API_BASE_URL to connect to the FastAPI backend. Preferences currently filter the read-only catalog locally.'}
        </p>
      </div>

      {/* Account Authentication Panel */}
      {backendReady && (
        <section className="mt-8 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
          {isAuthenticated ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
                  Signed in as {profile.name}
                </h2>
                <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                  {profile.email} · {profile.city} · Bearer session held in memory only
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-4 text-sm font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-danger)] hover:text-[var(--color-danger)] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
                    {authMode === 'login' ? 'Sign in to your account' : 'Create a Twiggy Genie account'}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                    Passwords are hashed with Argon2 server-side. Auth tokens stay in memory only.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthError(null);
                    }}
                    className={`min-h-[36px] rounded-lg border px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                      authMode === 'login'
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                        : 'border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setAuthError(null);
                    }}
                    className={`min-h-[36px] rounded-lg border px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                      authMode === 'signup'
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                        : 'border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    Sign up
                  </button>
                </div>
              </div>

              <form onSubmit={handleAuthSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {authMode === 'signup' && (
                  <label className="block">
                    <span className="text-sm font-medium text-[var(--color-ink)]">Name</span>
                    <input
                      type="text"
                      required
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder="Your name"
                      className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
                    />
                  </label>
                )}
                <label className="block">
                  <span className="text-sm font-medium text-[var(--color-ink)]">Email</span>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-sm font-medium text-[var(--color-ink)]">Password</span>
                  <input
                    type="password"
                    required
                    minLength={authMode === 'signup' ? 8 : 1}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder={authMode === 'signup' ? 'Min 8 characters' : 'Your password'}
                    className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
                  />
                </label>
                <div className={`flex items-end ${authMode === 'signup' ? 'sm:col-span-3' : ''}`}>
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--color-accent)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-50 sm:w-auto"
                  >
                    {authMode === 'login' ? (
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {authBusy
                        ? 'Please wait...'
                        : authMode === 'login'
                          ? 'Sign in'
                          : 'Create account'}
                    </span>
                  </button>
                </div>
              </form>

              {authError && (
                <p className="mt-3 text-sm font-medium text-[var(--color-danger)]">{authError}</p>
              )}
            </div>
          )}
        </section>
      )}

      <form onSubmit={handleSave} className="mt-8 space-y-8">
        {/* Account Details & City */}
        <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
            Personal details, city &amp; budget
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Used for restaurant discovery, ETA calculation, and Genie recommendations.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-[var(--color-ink)]">Full name</span>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => {
                  setSavedNotice(false);
                  setDraft({ ...draft, name: e.target.value });
                }}
                className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[var(--color-ink)]">Active dataset city</span>
              <select
                value={draft.city}
                onChange={(e) => {
                  setSavedNotice(false);
                  const nextCity = e.target.value;
                  setDraft({
                    ...draft,
                    city: nextCity,
                    addresses: draft.addresses.map((a) =>
                      a.id === draft.activeAddressId ? { ...a, city: nextCity } : a
                    ),
                  });
                }}
                className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
              >
                {ALL_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[var(--color-ink)]">Phone number</span>
              <input
                type="tel"
                value={draft.phone}
                onChange={(e) => {
                  setSavedNotice(false);
                  setDraft({ ...draft, phone: e.target.value });
                }}
                className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] tabular-nums focus:border-[var(--color-accent)] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[var(--color-ink)]">Default budget (₹)</span>
              <input
                type="number"
                min={0}
                max={100000}
                step={50}
                value={draft.budget}
                onChange={(e) => {
                  setSavedNotice(false);
                  setDraft({ ...draft, budget: Math.max(0, Number(e.target.value) || 0) });
                }}
                className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] tabular-nums focus:border-[var(--color-accent)] focus:outline-none"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-sm font-medium text-[var(--color-ink)]">Email address</span>
              <input
                type="email"
                value={draft.email}
                readOnly={isAuthenticated}
                onChange={(e) => {
                  setSavedNotice(false);
                  setDraft({ ...draft, email: e.target.value });
                }}
                className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] read-only:opacity-70 focus:border-[var(--color-accent)] focus:outline-none"
              />
            </label>
          </div>
        </section>

        {/* Vegetarian / Dietary Preferences */}
        <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
            Dietary preference
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Enforced server-side on cart additions, order placement, and Genie AI responses.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {DIET_OPTIONS.map((opt) => {
              const selected = draft.dietPreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSavedNotice(false);
                    setDraft({ ...draft, dietPreference: opt.id });
                  }}
                  className={`flex flex-col rounded-xl border p-4 text-left transition-colors ${
                    selected
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-ink)]'
                  }`}
                >
                  <span className="flex items-center justify-between text-sm font-semibold text-[var(--color-ink)]">
                    {opt.label}
                    {selected && <Check className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />}
                  </span>
                  <span className="mt-1 text-xs text-[var(--color-ink-muted)]">{opt.desc}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 border-t border-[var(--color-line)] pt-6 sm:grid-cols-2">
            <div>
              <p className="text-sm font-medium text-[var(--color-ink)]">Preferred spice level</p>
              <div className="mt-2.5 flex gap-2">
                {SPICE_OPTIONS.map((level) => {
                  const active = draft.spiceTolerance === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => {
                        setSavedNotice(false);
                        setDraft({ ...draft, spiceTolerance: level });
                      }}
                      className={`min-h-[38px] flex-1 rounded-lg border px-3 text-sm font-medium transition-colors ${
                        active
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                          : 'border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                      }`}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--color-ink)]">No onion / no garlic</p>
                <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                  Saved preference note sent with your profile.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.avoidOnionGarlic}
                onClick={() => {
                  setSavedNotice(false);
                  setDraft({ ...draft, avoidOnionGarlic: !draft.avoidOnionGarlic });
                }}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  draft.avoidOnionGarlic ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    draft.avoidOnionGarlic ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>

        {/* Food Allergies */}
        <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
            Food allergies &amp; intolerances
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            All 7 canonical allergens from the official dishes.json dataset are enforced server-side.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            {CANONICAL_ALLERGENS.map((code) => {
              const selected = draft.allergies.includes(code);
              const label = getAllergenLabel(code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleAllergy(code)}
                  className={`min-h-[38px] rounded-lg border px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                      : 'border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink)] hover:border-[var(--color-ink)]'
                  }`}
                >
                  {selected ? `Avoiding: ${label}` : label}
                </button>
              );
            })}
          </div>

          {draft.allergies.filter((a) => !CANONICAL_ALLERGENS.includes(a as (typeof CANONICAL_ALLERGENS)[number])).length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {draft.allergies
                .filter((a) => !CANONICAL_ALLERGENS.includes(a as (typeof CANONICAL_ALLERGENS)[number]))
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => toggleAllergy(custom)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3 text-xs font-medium text-[var(--color-danger)]"
                  >
                    <span>Avoiding: {getAllergenLabel(custom)}</span>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ))}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={customAllergy}
              onChange={(e) => setCustomAllergy(e.target.value)}
              placeholder="Add another allergy note"
              aria-label="Add custom allergy"
              className="h-11 flex-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-subtle)] focus:border-[var(--color-accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={addCustomAllergy}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-4 text-sm font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add allergy</span>
            </button>
          </div>
        </section>

        {/* Saved Address & Instructions */}
        <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
            Delivery address
          </h2>
          {activeAddress && (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block sm:col-span-3">
                <span className="text-sm font-medium text-[var(--color-ink)]">Street / Flat</span>
                <input
                  type="text"
                  value={activeAddress.line1}
                  onChange={(e) => updateActiveAddressField('line1', e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-medium text-[var(--color-ink)]">Neighborhood / Area</span>
                <input
                  type="text"
                  value={activeAddress.neighborhood}
                  onChange={(e) => updateActiveAddressField('neighborhood', e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-[var(--color-ink)]">Pincode</span>
                <input
                  type="text"
                  value={activeAddress.pincode}
                  onChange={(e) => updateActiveAddressField('pincode', e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 text-sm text-[var(--color-ink)] tabular-nums focus:border-[var(--color-accent)] focus:outline-none"
                />
              </label>
            </div>
          )}

          <label className="mt-5 block">
            <span className="text-sm font-medium text-[var(--color-ink)]">
              Delivery instructions
            </span>
            <textarea
              rows={2}
              value={draft.deliveryInstructions}
              onChange={(e) => {
                setSavedNotice(false);
                setDraft({ ...draft, deliveryInstructions: e.target.value });
              }}
              className="mt-1.5 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent)] focus:outline-none"
            />
          </label>
        </section>

        {/* Save Action Bar */}
        <div className="flex flex-col items-start justify-between gap-4 border-t border-[var(--color-line)] pt-6 sm:flex-row sm:items-center">
          <div className="text-sm text-[var(--color-ink-muted)]">
            {saveError ? (
              <span className="font-semibold text-[var(--color-danger)]">{saveError}</span>
            ) : savedNotice ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-accent)]">
                <Check className="h-4 w-4" aria-hidden="true" />
                {isAuthenticated
                  ? `Saved to backend (${draft.city} · ${getDietPreferenceLabel(draft.dietPreference)})`
                  : `Saved locally (${draft.city} · ${getDietPreferenceLabel(draft.dietPreference)})`}
              </span>
            ) : (
              <span>Changes update allergen guards and Genie replies immediately after saving.</span>
            )}
          </div>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex min-h-[46px] items-center rounded-lg bg-[var(--color-accent)] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isSaving ? 'Saving...' : 'Save preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}

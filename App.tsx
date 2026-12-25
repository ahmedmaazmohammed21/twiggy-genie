import { useEffect, useMemo, useState } from 'react';
import type {
  AppView,
  BackendCart,
  CartItem,
  ChatMessage,
  DietPreference,
  MenuItem,
  OrderRecord,
  PreviewOrderResult,
  UserProfile,
} from './types/domain';
import {
  authApi,
  backendOrderToRecord,
  backendUserToProfile,
  cartApi,
  chatApi,
  genieService,
  isBackendConfigured,
  menuService,
  ordersApi,
  profileService,
  restaurantService,
  setAuthToken,
} from './services/api';
import { Header, MobileBottomNav } from './components/Header';
import { Footer } from './components/Footer';
import { HomeView } from './components/HomeView';
import { DiscoveryView } from './components/DiscoveryView';
import { GenieChatView } from './components/GenieChatView';
import { ProfileView } from './components/ProfileView';
import { OrdersView } from './components/OrdersView';
import { CartDrawer } from './components/CartDrawer';

function cartRowsFromBackend(cart: BackendCart): Array<{ menuItemId: string; quantity: number }> {
  return cart.items.map((item) => ({ menuItemId: item.dish_id, quantity: item.quantity }));
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('home');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);

  // Auth JWT lives strictly in memory (React state + api.ts module var), never localStorage
  const [authToken, setAuthTokenState] = useState<string | null>(null);
  const isAuthenticated = Boolean(authToken);

  const [profile, setProfile] = useState<UserProfile>(() => profileService.load());
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [cartRows, setCartRows] = useState<Array<{ menuItemId: string; quantity: number }>>([]);
  const [pendingPreview, setPendingPreview] = useState<PreviewOrderResult | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    genieService.buildWelcomeMessage(profileService.load(), false),
  ]);
  const [toast, setToast] = useState<string | null>(null);

  const allRestaurants = useMemo(() => restaurantService.list(), []);
  const allMenuItems = useMemo(() => menuService.list(), []);

  useEffect(() => {
    setAuthToken(authToken);
  }, [authToken]);

  useEffect(() => {
    if (!isAuthenticated) {
      profileService.save(profile);
    }
  }, [profile, isAuthenticated]);

  // Keep welcome message synchronized with active profile & connection state
  useEffect(() => {
    const refreshedWelcome = genieService.buildWelcomeMessage(profile, isAuthenticated);
    setMessages((prev) => {
      if (prev.length === 0) return [refreshedWelcome];
      return prev.map((msg) => (msg.id === 'msg-welcome' ? refreshedWelcome : msg));
    });
  }, [profile, isAuthenticated]);

  const showToast = (text: string) => {
    setToast(text);
    window.setTimeout(() => {
      setToast((current) => (current === text ? null : current));
    }, 3200);
  };

  const syncAuthenticatedWorkspace = async (token: string) => {
    setAuthToken(token);
    setAuthTokenState(token);
    const [me, cart, userOrders, history] = await Promise.all([
      authApi.getProfile(),
      cartApi.getCart(),
      ordersApi.listOrders(),
      chatApi.getHistory(),
    ]);

    const syncedProfile = backendUserToProfile(me, profile);
    setProfile(syncedProfile);
    setCartRows(cartRowsFromBackend(cart));
    setOrders(userOrders);
    setPendingPreview(null);

    const welcome = genieService.buildWelcomeMessage(syncedProfile, true);
    if (history.length > 0) {
      const mappedHistory: ChatMessage[] = history.map((turn) => ({
        id: `hist-${turn.id}`,
        role: turn.role,
        content: turn.content,
        timestamp: new Date(turn.created_at).toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
        }),
        recommendedItemIds: turn.recommended_dish_ids,
        recommendedRestaurantIds: turn.recommended_restaurant_ids,
        toolCalls: turn.tool_calls,
        safetyNotes: turn.safety_notes,
        provider: turn.provider,
      }));
      setMessages([welcome, ...mappedHistory]);
    } else {
      setMessages([welcome]);
    }
  };

  const handleLogin = async (email: string, password: string) => {
    const res = await authApi.login(email, password);
    await syncAuthenticatedWorkspace(res.token);
    showToast(`Signed in as ${res.user.name}`);
  };

  const handleSignup = async (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    diet: DietPreference;
    allergens: string[];
    budget: number;
  }) => {
    const res = await authApi.signup(payload);
    await syncAuthenticatedWorkspace(res.token);
    showToast(`Welcome to Twiggy Genie, ${res.user.name}!`);
  };

  const handleLogout = () => {
    setAuthToken(null);
    setAuthTokenState(null);
    setCartRows([]);
    setOrders([]);
    setPendingPreview(null);
    setMessages([genieService.buildWelcomeMessage(profile, false)]);
    showToast('Signed out');
  };

  const handleSaveProfile = async (next: UserProfile) => {
    if (isAuthenticated) {
      const activeAddr =
        next.addresses.find((a) => a.id === next.activeAddressId) ?? next.addresses[0];
      const updated = await authApi.updateProfile({
        name: next.name,
        phone: next.phone,
        address_line1: activeAddr?.line1 ?? '',
        neighborhood: activeAddr?.neighborhood ?? '',
        city: next.city,
        pincode: activeAddr?.pincode ?? '',
        diet: next.dietPreference,
        allergens: next.allergies,
        budget: next.budget,
        spice_tolerance: next.spiceTolerance,
        avoid_onion_garlic: next.avoidOnionGarlic,
        delivery_instructions: next.deliveryInstructions,
      });
      setProfile(backendUserToProfile(updated, next));
      showToast('Preferences saved to backend');
    } else {
      setProfile(next);
      showToast('Preferences updated locally');
    }
  };

  const cartItems: CartItem[] = useMemo(() => {
    return cartRows
      .map((row) => {
        const item = menuService.getById(row.menuItemId);
        return item ? { item, quantity: row.quantity } : null;
      })
      .filter((entry): entry is CartItem => Boolean(entry));
  }, [cartRows]);

  const cartCount = cartItems.reduce((sum, entry) => sum + entry.quantity, 0);
  const cartSubtotal = cartItems.reduce(
    (sum, entry) => sum + entry.item.price * entry.quantity,
    0
  );

  const getQuantity = (menuItemId: string) => {
    return cartRows.find((r) => r.menuItemId === menuItemId)?.quantity ?? 0;
  };

  const handleAddItem = async (item: MenuItem) => {
    if (!item.restaurantIsOpen) {
      showToast(`${item.restaurantName} is currently closed`);
      return;
    }

    if (isBackendConfigured() && isAuthenticated) {
      try {
        const updatedCart = await cartApi.addItem(item.id, 1);
        setCartRows(cartRowsFromBackend(updatedCart));
        setPendingPreview(null);
        showToast(`Added ${item.name} (${item.id}) to cart`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to add item to cart');
      }
      return;
    }

    // Local preview cart for browsing before sign-in (never submits fake orders)
    setCartRows((prev) => {
      const existing = prev.find((r) => r.menuItemId === item.id);
      if (existing) {
        return prev.map((r) =>
          r.menuItemId === item.id ? { ...r, quantity: r.quantity + 1 } : r
        );
      }
      return [...prev, { menuItemId: item.id, quantity: 1 }];
    });
    setPendingPreview(null);
    showToast(
      isBackendConfigured()
        ? `Added ${item.name} locally — sign in under Profile to place orders`
        : `Added ${item.name} (${item.id}) to read-only cart`
    );
  };

  const handleDecrementItem = async (menuItemId: string) => {
    const currentQty = getQuantity(menuItemId);
    if (isBackendConfigured() && isAuthenticated) {
      try {
        const nextQty = Math.max(0, currentQty - 1);
        const updatedCart =
          nextQty === 0
            ? await cartApi.removeItem(menuItemId)
            : await cartApi.updateItem(menuItemId, nextQty);
        setCartRows(cartRowsFromBackend(updatedCart));
        setPendingPreview(null);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update cart');
      }
      return;
    }

    setCartRows((prev) =>
      prev
        .map((r) => (r.menuItemId === menuItemId ? { ...r, quantity: r.quantity - 1 } : r))
        .filter((r) => r.quantity > 0)
    );
    setPendingPreview(null);
  };

  const handleRemoveItem = async (menuItemId: string) => {
    if (isBackendConfigured() && isAuthenticated) {
      try {
        const updatedCart = await cartApi.removeItem(menuItemId);
        setCartRows(cartRowsFromBackend(updatedCart));
        setPendingPreview(null);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to remove item');
      }
      return;
    }
    setCartRows((prev) => prev.filter((r) => r.menuItemId !== menuItemId));
    setPendingPreview(null);
  };

  const handleClearCart = async () => {
    if (isBackendConfigured() && isAuthenticated) {
      try {
        const updatedCart = await cartApi.clearCart();
        setCartRows(cartRowsFromBackend(updatedCart));
        setPendingPreview(null);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to clear cart');
      }
      return;
    }
    setCartRows([]);
    setPendingPreview(null);
  };

  const handlePreviewOrder = async (deliveryAddress?: string) => {
    const preview = await ordersApi.previewOrder(deliveryAddress);
    setPendingPreview(preview);
    setCartRows(cartRowsFromBackend(preview.cart));
    showToast('Server order preview ready — confirm to place');
  };

  const handleConfirmOrder = async (confirmationId: string, confirmHighValue: boolean) => {
    const order = await ordersApi.placeOrder({
      confirmationId,
      confirmHighValue,
      deliveryInstructions: profile.deliveryInstructions,
    });
    setOrders((prev) => [order, ...prev]);
    setCartRows([]);
    setPendingPreview(null);
    setIsCartOpen(false);
    setActiveView('orders');
    showToast(`Order #${order.id} confirmed by backend!`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdvanceStatus = async (orderId: string) => {
    try {
      const updated = await ordersApi.advanceStatus(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      showToast(`Order #${orderId} updated to ${updated.status}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to advance order status');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const updated = await ordersApi.cancelOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      showToast(`Order #${orderId} cancelled`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel order');
    }
  };

  const handleSendLiveMessage = async (
    text: string,
    opts?: { confirmationId?: string; confirmHighValue?: boolean; intentId?: number }
  ) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
    });
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      intentId: opts?.intentId,
      timestamp: nowTime,
    };
    setMessages((prev) => [...prev, userMsg]);

    const res = await chatApi.sendMessage({
      message: text,
      confirmationId: opts?.confirmationId,
      confirmHighValue: opts?.confirmHighValue,
    });

    setCartRows(cartRowsFromBackend(res.cart));
    if (res.preview) {
      setPendingPreview(res.preview);
    }
    const mappedOrder = res.order ? backendOrderToRecord(res.order) : null;
    if (mappedOrder) {
      setOrders((prev) => [mappedOrder, ...prev.filter((o) => o.id !== mappedOrder.id)]);
      setPendingPreview(null);
    }

    const assistantMsg: ChatMessage = {
      id: `asst-${Date.now()}`,
      role: 'assistant',
      content: res.reply,
      timestamp: new Date().toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
      }),
      recommendedItemIds: res.recommended_dishes.map((d) => d.id),
      recommendedRestaurantIds: res.recommended_restaurants.map((r) => r.id),
      provider: res.provider,
      model: res.model,
      toolCalls: res.tool_calls,
      preview: res.preview,
      order: mappedOrder,
      safetyNotes: res.safety_notes,
      requiresClarification: res.requires_clarification,
      requiresConfirmation: res.requires_confirmation,
      latencyMs: res.latency_ms,
      estimatedCostUsd: res.estimated_cost_usd,
    };
    setMessages((prev) => [...prev, assistantMsg]);
  };

  const handleConfirmChatPreview = async (
    preview: PreviewOrderResult,
    confirmHighValue: boolean
  ) => {
    const order = await ordersApi.placeOrder({
      confirmationId: preview.confirmation_id,
      confirmHighValue,
      deliveryInstructions: profile.deliveryInstructions,
    });
    setOrders((prev) => [order, ...prev]);
    setCartRows([]);
    setPendingPreview(null);
    setMessages((prev) => [
      ...prev,
      {
        id: `confirmed-${Date.now()}`,
        role: 'assistant',
        content: `Confirmed! Order #${order.id} has been placed with ${order.restaurantName} (${order.status}).`,
        timestamp: new Date().toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
        }),
        order,
        provider: 'backend-orders-api',
      },
    ]);
    showToast(`Order #${order.id} confirmed!`);
  };

  const handleResetChat = () => {
    setMessages([genieService.buildWelcomeMessage(profile, isAuthenticated)]);
  };

  const handleReorder = async (order: OrderRecord) => {
    if (!isBackendConfigured() || !isAuthenticated) {
      showToast('Sign in under Profile to reorder items to your live cart');
      setActiveView('profile');
      return;
    }

    let addedCount = 0;
    let skipped = 0;
    for (const orderItem of order.items) {
      try {
        const updatedCart = await cartApi.addItem(orderItem.menuItemId, orderItem.quantity);
        setCartRows(cartRowsFromBackend(updatedCart));
        addedCount += 1;
      } catch {
        skipped += 1;
      }
    }

    if (addedCount > 0) {
      setIsCartOpen(true);
      showToast(
        skipped > 0
          ? `Added ${addedCount} item(s) from #${order.id} (${skipped} blocked/unavailable)`
          : `Added items from Order #${order.id} to cart`
      );
    } else {
      showToast(`Items from #${order.id} could not be reordered`);
    }
  };

  const handleNavigate = (view: AppView) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectRestaurant = (restaurantId: string) => {
    setSelectedRestaurantId(restaurantId);
    setActiveView('discover');
    window.setTimeout(() => {
      document.getElementById('menu-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)] text-[var(--color-ink)]">
      <Header
        activeView={activeView}
        onNavigate={handleNavigate}
        cartCount={cartCount}
        cartSubtotal={cartSubtotal}
        onOpenCart={() => setIsCartOpen(true)}
      />

      <main className="flex-1">
        {activeView === 'home' && (
          <HomeView
            restaurants={allRestaurants}
            menuItems={allMenuItems}
            profile={profile}
            getQuantity={getQuantity}
            onAdd={(item) => void handleAddItem(item)}
            onDecrement={(id) => void handleDecrementItem(id)}
            onNavigate={handleNavigate}
            onSelectRestaurant={handleSelectRestaurant}
          />
        )}

        {activeView === 'discover' && (
          <DiscoveryView
            totalRestaurantsCount={allRestaurants.length}
            totalDishesCount={allMenuItems.length}
            profile={profile}
            selectedRestaurantId={selectedRestaurantId}
            onSelectRestaurant={setSelectedRestaurantId}
            getQuantity={getQuantity}
            onAdd={(item) => void handleAddItem(item)}
            onDecrement={(id) => void handleDecrementItem(id)}
          />
        )}

        {activeView === 'genie' && (
          <GenieChatView
            messages={messages}
            isAuthenticated={isAuthenticated}
            onSendLiveMessage={handleSendLiveMessage}
            onConfirmPreview={handleConfirmChatPreview}
            onResetChat={handleResetChat}
            totalRestaurantsCount={allRestaurants.length}
            totalDishesCount={allMenuItems.length}
            profile={profile}
            getQuantity={getQuantity}
            onAdd={(item) => void handleAddItem(item)}
            onNavigate={handleNavigate}
            onSelectRestaurant={handleSelectRestaurant}
          />
        )}

        {activeView === 'profile' && (
          <ProfileView
            profile={profile}
            isAuthenticated={isAuthenticated}
            onSaveProfile={handleSaveProfile}
            onLogin={handleLogin}
            onSignup={handleSignup}
            onLogout={handleLogout}
          />
        )}

        {activeView === 'orders' && (
          <OrdersView
            orders={orders}
            isAuthenticated={isAuthenticated}
            onAdvanceStatus={handleAdvanceStatus}
            onCancelOrder={handleCancelOrder}
            onReorder={(order) => void handleReorder(order)}
            onGoToProfile={() => handleNavigate('profile')}
          />
        )}
      </main>

      <Footer onNavigate={handleNavigate} />

      <MobileBottomNav activeView={activeView} onNavigate={handleNavigate} />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartItems}
        profile={profile}
        isAuthenticated={isAuthenticated}
        pendingPreview={pendingPreview}
        onIncrement={(item) => void handleAddItem(item)}
        onDecrement={(id) => void handleDecrementItem(id)}
        onRemove={(id) => void handleRemoveItem(id)}
        onClear={() => void handleClearCart()}
        onPreviewOrder={handlePreviewOrder}
        onConfirmOrder={handleConfirmOrder}
        onDismissPreview={() => setPendingPreview(null)}
        onGoToProfile={() => {
          setIsCartOpen(false);
          handleNavigate('profile');
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-20 z-40 rounded-lg bg-[var(--color-ink)] px-4 py-2.5 text-sm font-medium text-white shadow-lg md:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

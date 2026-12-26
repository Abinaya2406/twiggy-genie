import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Clock,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Star,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../app/AuthContext";
import { useCart } from "../../app/CartContext";
import { useToast } from "../../app/ToastContext";
import { AllergySafetyBadge, SpiceIndicator, VegBadge } from "../../components/SafetyBadges";
import { EmptyState, ErrorBanner, LoadingSpinner } from "../../components/StatusStates";
import { ApiError, api } from "../../services/api";
import {
  cuisineEmoji,
  cuisineGradient,
  formatCurrency,
  formatPriceBand,
} from "../../services/format";
import type { MenuItem, RestaurantItem } from "../../services/types";

export function RestaurantDetailPage() {
  const { restaurantId = "" } = useParams();
  const { isAuthenticated } = useAuth();
  const { cart, addItem, updateItem } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [restaurant, setRestaurant] = useState<RestaurantItem | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuQuery, setMenuQuery] = useState("");
  const [dietary, setDietary] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [safeForMe, setSafeForMe] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const loadRestaurantAndMenu = async () => {
    setLoading(true);
    setError(null);
    try {
      const [restRes, menuRes] = await Promise.all([
        api.getRestaurant(restaurantId),
        api.getRestaurantMenu(restaurantId, {
          q: menuQuery || undefined,
          dietary: dietary || undefined,
          maxPrice: maxPrice ? Number(maxPrice) : undefined,
          safeForMe: isAuthenticated && safeForMe ? true : undefined,
          sortBy: "price_asc",
          limit: 100,
        }),
      ]);
      setRestaurant(restRes.restaurant);
      setMenuItems(menuRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load restaurant.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (restaurantId) {
      void loadRestaurantAndMenu();
    }
  }, [restaurantId, menuQuery, dietary, maxPrice, safeForMe, isAuthenticated]);

  const getCartQuantity = (menuItemId: string): number => {
    if (!cart || cart.restaurant?.id !== restaurantId) return 0;
    return cart.items.find((entry) => entry.menuItemId === menuItemId)?.quantity ?? 0;
  };

  const handleAdd = async (item: MenuItem) => {
    if (!isAuthenticated) {
      showToast("info", "Please sign in to add items to your cart.");
      navigate("/login", { state: { from: `/restaurants/${restaurantId}` } });
      return;
    }
    setMutatingId(item.id);
    try {
      await addItem({ menuItemId: item.id, quantity: 1 });
      showToast("success", `Added ${item.name} to your cart.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.message.includes("different restaurant")) {
        const ok = window.confirm(
          "Your cart currently has items from another restaurant. Replace it with items from this restaurant?"
        );
        if (ok) {
          try {
            await addItem({ menuItemId: item.id, quantity: 1, replaceRestaurantCart: true });
            showToast("success", `Started a new cart with ${item.name}.`);
          } catch (inner) {
            showToast("error", inner instanceof Error ? inner.message : "Could not add item.");
          }
        }
      } else {
        showToast("error", err instanceof Error ? err.message : "Could not add item.");
      }
    } finally {
      setMutatingId(null);
    }
  };

  const handleQty = async (menuItemId: string, nextQty: number) => {
    setMutatingId(menuItemId);
    try {
      await updateItem(menuItemId, nextQty);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not update quantity.");
    } finally {
      setMutatingId(null);
    }
  };

  if (loading && !restaurant) {
    return <LoadingSpinner label="Loading restaurant menu..." />;
  }

  if (error && !restaurant) {
    return (
      <div className="space-y-4">
        <Link to="/restaurants" className="btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Back to restaurants
        </Link>
        <ErrorBanner message={error} onRetry={loadRestaurantAndMenu} />
      </div>
    );
  }

  if (!restaurant) return null;

  const openNow = restaurant.availability.isOpenNow;
  const hours = restaurant.operatingHours[0];

  return (
    <div className="space-y-6">
      <Link
        to="/restaurants"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-600 transition hover:text-brand-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to restaurants
      </Link>

      {/* Restaurant Hero Card */}
      <div className="card overflow-hidden">
        <div
          className={`flex flex-col justify-between gap-4 bg-gradient-to-br p-6 text-white sm:flex-row sm:items-center sm:p-8 ${cuisineGradient(restaurant.cuisines[0])}`}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  openNow ? "bg-emerald-600 text-white" : "bg-zinc-900/90 text-rose-200"
                }`}
              >
                {openNow ? "Open now" : "Closed — orders disabled"}
              </span>
              <span className="rounded-full bg-white/20 px-2.5 py-1 font-mono text-xs font-semibold">
                {restaurant.id}
              </span>
              {restaurant.priceBand && (
                <span className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-semibold">
                  {formatPriceBand(restaurant.priceBand)}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-extrabold sm:text-4xl">{restaurant.name}</h1>
            <p className="text-sm text-white/90">{restaurant.cuisines.join(" • ")}</p>
          </div>
          <span className="text-6xl drop-shadow" aria-hidden="true">
            {cuisineEmoji(restaurant.cuisines[0])}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3 sm:p-6">
          <div className="flex items-center gap-2.5 text-sm text-zinc-700">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            <span>
              <strong>{restaurant.rating !== null ? restaurant.rating.toFixed(1) : "—"}</strong>{" "}
              rating
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-sm text-zinc-700">
            <MapPin className="h-4 w-4 text-brand-600" />
            <span>
              {restaurant.city || "Location unlisted"}
              {restaurant.lat !== null && restaurant.lng !== null
                ? ` (${restaurant.lat.toFixed(3)}, ${restaurant.lng.toFixed(3)})`
                : ""}
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-sm text-zinc-700">
            <Clock className="h-4 w-4 text-zinc-500" />
            <span>
              {hours ? `${hours.openTime}–${hours.closeTime} IST` : "Hours unavailable"}
              {restaurant.deliveryFee !== null
                ? ` · Fee ${formatCurrency(restaurant.deliveryFee, restaurant.currency)}`
                : ""}
            </span>
          </div>
          {restaurant.description && (
            <p className="rounded-xl bg-zinc-50 p-3 text-xs text-zinc-600 sm:col-span-3">
              <strong className="text-zinc-800">Restaurant note (dataset text):</strong>{" "}
              {restaurant.description}
            </p>
          )}
        </div>
      </div>

      {/* Menu filter bar */}
      <div className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={menuQuery}
            onChange={(e) => setMenuQuery(e.target.value)}
            placeholder="Search this menu..."
            className="input-field pl-10"
          />
        </div>
        <select
          value={dietary}
          onChange={(e) => setDietary(e.target.value)}
          aria-label="Dietary filter"
          className="input-field"
        >
          <option value="">All diets</option>
          <option value="veg">Veg</option>
          <option value="jain">Jain-friendly</option>
          <option value="egg">Egg</option>
          <option value="nonveg">Non-Veg</option>
        </select>
        <input
          type="number"
          min={0}
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Max price (₹)"
          aria-label="Maximum dish price"
          className="input-field"
        />
        {isAuthenticated && (
          <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 sm:col-span-4">
            <input
              type="checkbox"
              checked={safeForMe}
              onChange={(e) => setSafeForMe(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-emerald-300 text-emerald-600"
            />
            Hide dishes that conflict with my allergy profile
          </label>
        )}
      </div>

      {/* Menu Items */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-zinc-900">
            Menu ({menuItems.length} {menuItems.length === 1 ? "dish" : "dishes"})
          </h2>
          {cart && cart.restaurant?.id === restaurantId && cart.items.length > 0 && (
            <Link to="/cart" className="btn-primary py-2 text-xs">
              <ShoppingBag className="h-3.5 w-3.5" />
              View Cart · {formatCurrency(cart.total, cart.currency)}
            </Link>
          )}
        </div>

        {loading ? (
          <LoadingSpinner label="Filtering menu..." />
        ) : menuItems.length === 0 ? (
          <EmptyState
            title="No dishes match your filters"
            description="Try removing your search query or adjusting the dietary/price filters."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {menuItems.map((item) => {
              const qty = getCartQuantity(item.id);
              const blocked = item.allergySafety?.status === "BLOCKED";
              const disabledAdd = blocked || !openNow || !item.isAvailable || mutatingId === item.id;

              return (
                <div key={item.id} className="card flex items-start justify-between gap-4 p-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <VegBadge vegType={item.vegType} />
                      {item.jainFriendly && (
                        <span className="rounded-md border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-700">
                          Jain
                        </span>
                      )}
                      <SpiceIndicator level={item.spiceLevel} />
                      <span className="font-mono text-[11px] text-zinc-400">{item.id}</span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-zinc-900">{item.name}</h3>
                      {item.description && (
                        <p className="mt-0.5 text-xs text-zinc-500">{item.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                      <span className="text-sm font-extrabold text-zinc-900">
                        {formatCurrency(item.price, item.currency)}
                      </span>
                      {item.rating !== null && (
                        <span className="inline-flex items-center gap-0.5">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          {item.rating.toFixed(1)}
                        </span>
                      )}
                      {item.preparationTimeMinutes !== null && (
                        <span>Prep: {item.preparationTimeMinutes} min</span>
                      )}
                    </div>

                    <AllergySafetyBadge
                      safety={item.allergySafety}
                      allergens={item.allergens}
                      ingredients={item.ingredients}
                    />
                  </div>

                  <div className="shrink-0 self-center">
                    {qty > 0 ? (
                      <div className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-2 py-1.5">
                        <button
                          type="button"
                          disabled={mutatingId === item.id}
                          onClick={() => handleQty(item.id, qty - 1)}
                          className="rounded-lg p-1 text-brand-700 transition hover:bg-brand-100"
                          aria-label={`Decrease quantity of ${item.name}`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[20px] text-center text-sm font-bold text-brand-900">
                          {qty}
                        </span>
                        <button
                          type="button"
                          disabled={mutatingId === item.id || !openNow}
                          onClick={() => handleQty(item.id, qty + 1)}
                          className="rounded-lg p-1 text-brand-700 transition hover:bg-brand-100"
                          aria-label={`Increase quantity of ${item.name}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={disabledAdd}
                        onClick={() => handleAdd(item)}
                        className="btn-primary px-4 py-2 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {!openNow
                          ? "Closed"
                          : blocked
                            ? "Blocked"
                            : !item.isAvailable
                              ? "Unavailable"
                              : mutatingId === item.id
                                ? "Adding..."
                                : "Add"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

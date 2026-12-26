import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, RotateCcw, Search, SlidersHorizontal, Star } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/AuthContext";
import { useCart } from "../../app/CartContext";
import { useToast } from "../../app/ToastContext";
import { RestaurantCard } from "../../components/RestaurantCard";
import { AllergySafetyBadge, SpiceIndicator, VegBadge } from "../../components/SafetyBadges";
import { CardGridSkeleton, EmptyState, ErrorBanner, LoadingSpinner } from "../../components/StatusStates";
import { ApiError, api } from "../../services/api";
import { formatCurrency } from "../../services/format";
import type { CatalogFilters, MenuItem, RestaurantItem } from "../../services/types";

export function RestaurantsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const tab = searchParams.get("tab") === "dishes" ? "dishes" : "restaurants";
  const q = searchParams.get("q") || "";
  const city = searchParams.get("city") || "";
  const cuisine = searchParams.get("cuisine") || "";
  const dietary = searchParams.get("dietary") || "";
  const minRating = searchParams.get("minRating") || "";
  const minPrice = searchParams.get("minPrice") || "";
  const maxPrice = searchParams.get("maxPrice") || "";
  const openOnly = searchParams.get("openOnly") === "true";
  const safeForMe = searchParams.get("safeForMe") === "true";
  const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);

  const [facets, setFacets] = useState<CatalogFilters | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const updateParam = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    if (!("page" in updates)) {
      next.delete("page");
    }
    setSearchParams(next);
  };

  useEffect(() => {
    api
      .getFilters()
      .then((res) => setFacets(res.filters))
      .catch(() => {});
  }, []);

  const fetchResults = async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === "restaurants") {
        const res = await api.getRestaurants({
          q: q || undefined,
          city: city || undefined,
          cuisine: cuisine || undefined,
          minRating: minRating ? Number(minRating) : undefined,
          openOnly: openOnly || undefined,
          sortBy: "rating_desc",
          page,
          limit: 12,
        });
        setRestaurants(res.items);
        setTotalItems(res.totalItems);
        setTotalPages(res.totalPages);
      } else {
        const res = await api.getMenuItems({
          q: q || undefined,
          dietary: dietary || undefined,
          minPrice: minPrice ? Number(minPrice) : undefined,
          maxPrice: maxPrice ? Number(maxPrice) : undefined,
          minRating: minRating ? Number(minRating) : undefined,
          availableOnly: true,
          safeForMe: isAuthenticated && safeForMe ? true : undefined,
          sortBy: "price_asc",
          page,
          limit: 18,
        });
        setDishes(res.items);
        setTotalItems(res.totalItems);
        setTotalPages(res.totalPages);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalog.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchResults();
  }, [tab, q, city, cuisine, dietary, minRating, minPrice, maxPrice, openOnly, safeForMe, page, isAuthenticated]);

  const handleQuickAdd = async (item: MenuItem) => {
    if (!isAuthenticated) {
      showToast("info", "Please sign in to add items to your cart.");
      navigate("/login", { state: { from: `/restaurants/${item.restaurantId}` } });
      return;
    }
    setAddingId(item.id);
    try {
      await addItem({ menuItemId: item.id, quantity: 1 });
      showToast("success", `Added ${item.name} to your cart.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.message.includes("different restaurant")) {
        const confirmed = window.confirm(
          "Your cart has items from another restaurant. Replace your cart with this item?"
        );
        if (confirmed) {
          try {
            await addItem({ menuItemId: item.id, quantity: 1, replaceRestaurantCart: true });
            showToast("success", `Started a new cart with ${item.name}.`);
          } catch (innerErr) {
            showToast("error", innerErr instanceof Error ? innerErr.message : "Failed to add item.");
          }
        }
      } else {
        showToast("error", err instanceof Error ? err.message : "Failed to add item.");
      }
    } finally {
      setAddingId(null);
    }
  };

  const clearAllFilters = () => {
    setSearchParams(tab === "dishes" ? { tab: "dishes" } : {});
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-zinc-900 sm:text-3xl">
            Discover Food & Restaurants
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Search the official India AI Open dataset ({totalItems}{" "}
            {tab === "restaurants" ? "restaurants" : "dishes"} matching)
          </p>
        </div>

        <div className="inline-flex w-fit rounded-xl border border-zinc-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => updateParam({ tab: null })}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === "restaurants"
                ? "bg-brand-600 text-white shadow-sm"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Restaurants
          </button>
          <button
            type="button"
            onClick={() => updateParam({ tab: "dishes" })}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === "dishes"
                ? "bg-brand-600 text-white shadow-sm"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Dishes
          </button>
        </div>
      </div>

      {/* Filters bar */}
      <div className="card space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-800">
            <SlidersHorizontal className="h-4 w-4 text-brand-600" />
            Search & Smart Filters
          </div>
          <button
            type="button"
            onClick={clearAllFilters}
            className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 transition hover:text-brand-600"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={q}
              onChange={(e) => updateParam({ q: e.target.value })}
              placeholder={
                tab === "restaurants"
                  ? "Search restaurant name, cuisine, or city..."
                  : "Search food name (e.g., Dosa, Biryani, Paneer)..."
              }
              className="input-field pl-10"
            />
          </div>

          {tab === "restaurants" ? (
            <>
              <select
                value={city}
                onChange={(e) => updateParam({ city: e.target.value })}
                aria-label="Filter by city"
                className="input-field"
              >
                <option value="">All cities</option>
                {(facets?.cities ?? []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={cuisine}
                onChange={(e) => updateParam({ cuisine: e.target.value })}
                aria-label="Filter by cuisine"
                className="input-field"
              >
                <option value="">All cuisines</option>
                {(facets?.cuisines ?? []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <select
                value={dietary}
                onChange={(e) => updateParam({ dietary: e.target.value })}
                aria-label="Filter by dietary preference"
                className="input-field"
              >
                <option value="">All dietary types</option>
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain-friendly</option>
                <option value="egg">Contains Egg</option>
                <option value="nonveg">Non-Vegetarian</option>
              </select>

              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => updateParam({ minPrice: e.target.value })}
                  placeholder="Min ₹"
                  aria-label="Minimum price"
                  className="input-field"
                />
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => updateParam({ maxPrice: e.target.value })}
                  placeholder="Max ₹"
                  aria-label="Maximum price"
                  className="input-field"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <select
            value={minRating}
            onChange={(e) => updateParam({ minRating: e.target.value })}
            aria-label="Minimum rating"
            className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700"
          >
            <option value="">Any rating</option>
            <option value="4.5">4.5★ & up</option>
            <option value="4">4.0★ & up</option>
            <option value="3.5">3.5★ & up</option>
          </select>

          {tab === "restaurants" ? (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => updateParam({ openOnly: e.target.checked ? "true" : null })}
                className="h-3.5 w-3.5 rounded border-zinc-300 text-brand-600"
              />
              Open now only
            </label>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Under ₹200", max: "200" },
                  { label: "Under ₹350", max: "350" },
                  { label: "Under ₹500", max: "500" },
                ].map((preset) => (
                  <button
                    key={preset.max}
                    type="button"
                    onClick={() => updateParam({ maxPrice: preset.max })}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      maxPrice === preset.max
                        ? "border-brand-500 bg-brand-50 text-brand-700"
                        : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {isAuthenticated && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                  <input
                    type="checkbox"
                    checked={safeForMe}
                    onChange={(e) =>
                      updateParam({ safeForMe: e.target.checked ? "true" : null })
                    }
                    className="h-3.5 w-3.5 rounded border-emerald-300 text-emerald-600"
                  />
                  Safe for my allergy profile
                </label>
              )}
            </>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchResults} />}

      {loading ? (
        tab === "restaurants" ? (
          <CardGridSkeleton count={6} />
        ) : (
          <LoadingSpinner label="Searching official dishes..." />
        )
      ) : tab === "restaurants" ? (
        restaurants.length === 0 ? (
          <EmptyState
            title="No restaurants match your filters"
            description="Try clearing your search term, changing the city or cuisine, or disabling 'Open now only'."
            action={
              <button type="button" onClick={clearAllFilters} className="btn-primary">
                Clear filters
              </button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((restaurant) => (
              <RestaurantCard key={restaurant.id} restaurant={restaurant} />
            ))}
          </div>
        )
      ) : dishes.length === 0 ? (
        <EmptyState
          title="No dishes match your filters"
          description="Try raising your budget limit, removing the dietary filter, or searching another dish name."
          action={
            <button type="button" onClick={clearAllFilters} className="btn-primary">
              Clear filters
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {dishes.map((item) => {
            const blocked = item.allergySafety?.status === "BLOCKED";
            return (
              <div key={item.id} className="card flex flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <VegBadge vegType={item.vegType} />
                      {item.jainFriendly && (
                        <span className="rounded-md border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-700">
                          Jain
                        </span>
                      )}
                      <SpiceIndicator level={item.spiceLevel} />
                    </div>
                    <h3 className="mt-2 truncate text-base font-bold text-zinc-900">
                      {item.name}
                    </h3>
                    <Link
                      to={`/restaurants/${item.restaurantId}`}
                      className="text-xs font-medium text-brand-600 hover:underline"
                    >
                      Restaurant {item.restaurantId} · {item.id}
                    </Link>
                  </div>
                  {item.rating !== null && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-zinc-100 px-2 py-0.5 text-xs font-bold text-zinc-700">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                      {item.rating.toFixed(1)}
                    </span>
                  )}
                </div>

                <div className="mt-3">
                  <AllergySafetyBadge
                    safety={item.allergySafety}
                    allergens={item.allergens}
                    ingredients={item.ingredients}
                  />
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-zinc-100 pt-3">
                  <div>
                    <p className="text-base font-extrabold text-zinc-900">
                      {formatCurrency(item.price, item.currency)}
                    </p>
                    {item.preparationTimeMinutes !== null && (
                      <p className="text-[11px] text-zinc-500">
                        Prep: {item.preparationTimeMinutes} mins
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={blocked || addingId === item.id || !item.isAvailable}
                    onClick={() => handleQuickAdd(item)}
                    className="btn-primary px-3 py-2 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {blocked ? "Blocked" : addingId === item.id ? "Adding..." : "Add"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm">
          <span className="text-zinc-600">
            Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => updateParam({ page: String(page - 1) })}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => updateParam({ page: String(page + 1) })}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Bot,
  Search,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { RestaurantCard } from "../../components/RestaurantCard";
import { CardGridSkeleton, ErrorBanner } from "../../components/StatusStates";
import { api } from "../../services/api";
import { cuisineEmoji } from "../../services/format";
import type { CatalogFilters, RestaurantItem } from "../../services/types";

export function HomePage() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [topRestaurants, setTopRestaurants] = useState<RestaurantItem[]>([]);
  const [totalRestaurants, setTotalRestaurants] = useState<number | null>(null);
  const [filters, setFilters] = useState<CatalogFilters | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [restRes, filterRes] = await Promise.all([
        api.getRestaurants({ sortBy: "rating_desc", openOnly: true, page: 1, limit: 6 }),
        api.getFilters(),
      ]);
      setTopRestaurants(restRes.items);
      setTotalRestaurants(restRes.totalItems);
      setFilters(filterRes.filters);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load catalog preview.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    navigate(trimmed ? `/restaurants?q=${encodeURIComponent(trimmed)}` : "/restaurants");
  };

  return (
    <div className="space-y-12">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-zinc-900 via-zinc-900 to-brand-950 px-6 py-12 text-white shadow-lift sm:px-10 sm:py-16 lg:px-14">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-amber-500/15 blur-3xl" />

        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-brand-200 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5" />
            Powered by Streamable HTTP MCP & Deterministic Guardrails
          </div>

          <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-5xl lg:leading-[1.1]">
            Order real food safely with{" "}
            <span className="bg-gradient-to-r from-brand-300 to-amber-300 bg-clip-text text-transparent">
              Twiggy Genie
            </span>
          </h1>
          <p className="mt-4 max-w-2xl text-base text-zinc-300 sm:text-lg">
            Browse verified restaurants from the official competition dataset, protect every cart
            with live allergy and budget checks, and chat with Genie AI to order over MCP.
          </p>

          <form
            onSubmit={handleSearch}
            className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search restaurants, cuisines, or cities (e.g., South Indian, Bengaluru)..."
                className="w-full rounded-xl border border-white/15 bg-white py-3 pl-10 pr-4 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
              />
            </div>
            <button type="submit" className="btn-primary whitespace-nowrap px-6 py-3">
              Explore Food
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Link
              to="/restaurants?tab=dishes&dietary=veg&maxPrice=200"
              className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
            >
              🥗 Veg under ₹200
            </Link>
            <Link
              to="/restaurants?tab=dishes&dietary=jain"
              className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
            >
              🌿 Jain-friendly
            </Link>
            <Link
              to="/genie"
              className="rounded-full border border-brand-400/50 bg-brand-600/30 px-3 py-1.5 text-xs font-semibold text-brand-100 transition hover:bg-brand-600/50"
            >
              ✨ Ask Genie AI
            </Link>
            {totalRestaurants !== null && (
              <span className="ml-auto text-xs text-zinc-400">
                {totalRestaurants} open restaurants live on SQLite
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Feature highlights */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="card p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-bold text-zinc-900">Allergy Safety Guardrails</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Every dish is checked deterministically on the backend against your declared allergies.
            Missing allergen info is flagged as unknown—never assumed safe.
          </p>
        </div>

        <div className="card p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Wallet className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-bold text-zinc-900">Budget & Confirmation Gates</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Cart totals are always recomputed from live SQLite prices. Orders require an itemized
            preview and your explicit confirmation before placement.
          </p>
        </div>

        <div className="card p-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <Bot className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-base font-bold text-zinc-900">MCP-Powered Genie AI</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Chat naturally across multiple turns. Genie calls real Streamable HTTP MCP tools to
            search, filter, manage your cart, and track orders privately.
          </p>
        </div>
      </section>

      {/* Cuisines from official dataset */}
      {filters && filters.cuisines.length > 0 && (
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold text-zinc-900">Browse by Cuisine</h2>
            <Link
              to="/restaurants"
              className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700"
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {filters.cuisines.map((cuisine) => (
              <Link
                key={cuisine}
                to={`/restaurants?cuisine=${encodeURIComponent(cuisine)}`}
                className="card flex flex-col items-center gap-1.5 px-3 py-4 text-center transition hover:-translate-y-0.5 hover:border-brand-300 hover:bg-brand-50/40"
              >
                <span className="text-2xl" aria-hidden="true">
                  {cuisineEmoji(cuisine)}
                </span>
                <span className="text-xs font-semibold text-zinc-800">{cuisine}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Top rated open restaurants */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-zinc-900">Top Rated Open Restaurants</h2>
            <p className="text-sm text-zinc-500">
              Official competition dataset records loaded from SQLite
            </p>
          </div>
          <Link to="/restaurants" className="btn-secondary">
            <UtensilsCrossed className="h-4 w-4" />
            All Restaurants
          </Link>
        </div>

        {error && <ErrorBanner message={error} onRetry={loadData} />}
        {loading ? (
          <CardGridSkeleton count={6} />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {topRestaurants.map((restaurant) => (
              <RestaurantCard key={restaurant.id} restaurant={restaurant} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

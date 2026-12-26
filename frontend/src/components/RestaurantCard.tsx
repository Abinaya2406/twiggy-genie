import { Clock, MapPin, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { cuisineEmoji, cuisineGradient, formatPriceBand } from "../services/format";
import type { RestaurantItem } from "../services/types";

export function RestaurantCard({ restaurant }: { restaurant: RestaurantItem }) {
  const primaryCuisine = restaurant.cuisines[0];
  const hours = restaurant.operatingHours[0];
  const hoursLabel = hours ? `${hours.openTime}–${hours.closeTime}` : null;
  const priceBand = formatPriceBand(restaurant.priceBand);
  const openNow = restaurant.availability.isOpenNow;

  return (
    <Link
      to={`/restaurants/${restaurant.id}`}
      className="card group flex flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift"
    >
      <div
        className={`relative flex h-32 items-center justify-between bg-gradient-to-br p-4 ${cuisineGradient(primaryCuisine)}`}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.22),transparent_60%)]" />
        <div className="relative z-10 flex flex-col gap-1.5">
          <span
            className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-sm ${
              openNow
                ? "bg-emerald-600 text-white"
                : "bg-zinc-900/85 text-zinc-100"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${openNow ? "bg-emerald-200" : "bg-rose-400"}`}
            />
            {openNow ? "Open now" : "Closed"}
          </span>
          <span className="inline-flex w-fit rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-zinc-800 backdrop-blur">
            {restaurant.id}
          </span>
        </div>
        <span
          className="relative z-10 text-5xl drop-shadow-sm transition duration-200 group-hover:scale-110"
          aria-hidden="true"
        >
          {cuisineEmoji(primaryCuisine)}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-bold text-zinc-900 transition group-hover:text-brand-700">
            {restaurant.name}
          </h3>
          {restaurant.rating !== null && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">
              <Star className="h-3 w-3 fill-current" />
              {restaurant.rating.toFixed(1)}
            </span>
          )}
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-600">
          <span className="font-medium text-zinc-800">
            {restaurant.cuisines.join(" • ") || "Cuisine unlisted"}
          </span>
          {priceBand && <span className="text-zinc-400">·</span>}
          {priceBand && (
            <span className="font-semibold text-zinc-700" title={`Price band ${restaurant.priceBand}/4`}>
              {priceBand}
            </span>
          )}
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-xs text-zinc-500">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-brand-500" />
            {restaurant.city || restaurant.area || "Location unlisted"}
          </span>
          {hoursLabel ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-zinc-400" />
              {hoursLabel}
            </span>
          ) : restaurant.deliveryEstimate.minMinutes !== null ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-zinc-400" />
              {restaurant.deliveryEstimate.displayText}
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}

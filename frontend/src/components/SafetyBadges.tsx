import { ShieldAlert, ShieldCheck, ShieldQuestion, Flame } from "lucide-react";
import type { AllergyGuardrailEvaluation } from "../services/types";

export function VegBadge({ vegType }: { vegType: string | null | undefined }) {
  if (!vegType) return null;
  const key = vegType.toLowerCase();
  if (key === "veg") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700"
        title="Vegetarian"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-600" />
        Veg
      </span>
    );
  }
  if (key === "egg") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800"
        title="Contains Egg"
      >
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        Egg
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700"
      title="Non-Vegetarian"
    >
      <span className="h-2 w-2 rounded-full bg-rose-600" />
      Non-Veg
    </span>
  );
}

export function SpiceIndicator({ level }: { level: number | null | undefined }) {
  if (level === null || level === undefined || level <= 0) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-md bg-orange-50 px-1.5 py-0.5 text-[11px] font-medium text-orange-700"
      title={`Spice level ${level}/5`}
    >
      <Flame className="h-3 w-3" />
      {level}/5
    </span>
  );
}

export function AllergySafetyBadge({
  safety,
  allergens,
  ingredients,
}: {
  safety?: AllergyGuardrailEvaluation;
  allergens: string[] | null;
  ingredients: string[] | null;
}) {
  if (safety) {
    if (safety.status === "BLOCKED") {
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700"
          title={safety.message}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          Allergy Blocked ({safety.matchedAllergens.join(", ")})
        </span>
      );
    }
    if (safety.status === "UNKNOWN_WARNING") {
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"
          title={safety.message}
        >
          <ShieldQuestion className="h-3.5 w-3.5" />
          Allergens Unknown
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"
        title={safety.message}
      >
        <ShieldCheck className="h-3.5 w-3.5" />
        Safe for profile
      </span>
    );
  }

  // Unauthenticated view: never claim allergy-safe when metadata is missing (null)
  if (allergens === null && ingredients === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
        <ShieldQuestion className="h-3 w-3" />
        Allergen info unknown
      </span>
    );
  }

  if (allergens && allergens.length > 0) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1 text-[11px] font-medium text-rose-700">
        <ShieldAlert className="h-3 w-3 shrink-0" />
        Contains: {allergens.join(", ")}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500">
      No listed allergens
    </span>
  );
}

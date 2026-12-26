export function formatCurrency(amount: number, currency: string | null = "INR"): string {
  const code = (currency || "INR").toUpperCase();
  if (code === "INR") {
    return `₹${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
  }
  return `${code} ${amount.toFixed(2)}`;
}

export function formatPriceBand(band: number | null): string {
  if (!band || band < 1) return "";
  return "₹".repeat(Math.min(band, 4));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatOrderStatus(status: string): string {
  return status
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function cuisineGradient(cuisine: string | undefined): string {
  const key = (cuisine || "").toLowerCase();
  if (key.includes("south")) return "from-amber-500 via-orange-500 to-amber-600";
  if (key.includes("north")) return "from-orange-600 via-red-500 to-amber-600";
  if (key.includes("biryani")) return "from-amber-600 via-orange-600 to-rose-600";
  if (key.includes("chinese")) return "from-rose-500 via-red-500 to-orange-500";
  if (key.includes("dessert")) return "from-pink-500 via-rose-400 to-amber-400";
  if (key.includes("healthy")) return "from-emerald-500 via-teal-500 to-green-600";
  if (key.includes("sea")) return "from-sky-500 via-cyan-500 to-teal-500";
  if (key.includes("street")) return "from-yellow-500 via-orange-500 to-red-500";
  return "from-brand-500 via-orange-500 to-amber-600";
}

export function cuisineEmoji(cuisine: string | undefined): string {
  const key = (cuisine || "").toLowerCase();
  if (key.includes("south")) return "🥞";
  if (key.includes("north")) return "🍛";
  if (key.includes("biryani")) return "🍚";
  if (key.includes("chinese")) return "🍜";
  if (key.includes("dessert")) return "🍮";
  if (key.includes("healthy")) return "🥗";
  if (key.includes("sea")) return "🦐";
  if (key.includes("street")) return "🥘";
  return "🍽️";
}

export function generateIdempotencyKey(prefix = "order"): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

import { ERROR_CODES, type UserSafetyProfile } from "@twiggy-genie/shared";
import {
  deleteMenuItemById,
  deleteRestaurantById,
  findMenuItemById,
  findMenuItemBySourceId,
  findRestaurantById,
  findRestaurantBySourceId,
  findUserById,
  listMenuFilterFacets,
  listRestaurantFilterFacets,
  queryMenuItems,
  queryRestaurants,
  upsertMenuItemBySourceId,
  upsertRestaurantBySourceId,
  type MenuItemRecord,
  type MenuSortOption,
  type RestaurantRecord,
  type RestaurantSortOption,
} from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import { evaluateAllergyGuardrail } from "../../utils/guardrails.js";
import {
  calculateDeliveryEstimate,
  evaluateRestaurantOpenStatus,
  type OperatingHourEntry,
} from "../../utils/time.js";

function serializeRestaurant(
  doc: RestaurantRecord,
  now: Date = new Date(),
  includeRaw: boolean = false
) {
  const openStatus = evaluateRestaurantOpenStatus(
    {
      isOpen: doc.isOpen,
      operatingHours: doc.operatingHours,
      timeZone: doc.timeZone ?? undefined,
    },
    now
  );
  const deliveryEstimate = calculateDeliveryEstimate(
    doc.deliveryTimeMinMinutes,
    doc.deliveryTimeMaxMinutes,
    now
  );

  const raw = doc.rawAttributes ?? null;
  const lat = typeof raw?.lat === "number" ? raw.lat : null;
  const lng = typeof raw?.lng === "number" ? raw.lng : null;
  const priceBand = typeof raw?.price_band === "number" ? raw.price_band : null;

  return {
    id: doc.id,
    sourceId: doc.sourceId,
    name: doc.name,
    description: doc.description,
    cuisines: doc.cuisines,
    address: doc.address,
    city: doc.city,
    area: doc.area,
    lat,
    lng,
    priceBand,
    rating: doc.rating,
    ratingCount: doc.ratingCount,
    isOpen: doc.isOpen,
    availability: openStatus,
    operatingHours: doc.operatingHours,
    deliveryFee: doc.deliveryFee,
    currency: doc.currency,
    deliveryEstimate,
    ...(includeRaw ? { rawAttributes: doc.rawAttributes } : {}),
  };
}

function serializeMenuItem(
  doc: MenuItemRecord,
  safetyProfile?: Pick<UserSafetyProfile, "allergies" | "blockUnknownAllergens">,
  includeRaw: boolean = false
) {
  const allergySafety = safetyProfile
    ? evaluateAllergyGuardrail(
        [{ name: doc.name, allergens: doc.allergens, ingredients: doc.ingredients }],
        safetyProfile
      )
    : undefined;

  const raw = doc.rawAttributes ?? null;
  const vegType = typeof raw?.veg_type === "string" ? raw.veg_type : null;
  const jainFriendly = typeof raw?.jain_friendly === "boolean" ? raw.jain_friendly : null;
  const spiceLevel = typeof raw?.spice_level === "number" ? raw.spice_level : null;

  return {
    id: doc.id,
    sourceId: doc.sourceId,
    restaurantId: doc.restaurantId,
    name: doc.name,
    description: doc.description,
    category: doc.category,
    price: doc.price,
    currency: doc.currency,
    isAvailable: doc.isAvailable,
    dietaryTags: doc.dietaryTags,
    vegType,
    jainFriendly,
    spiceLevel,
    allergens: doc.allergens,
    ingredients: doc.ingredients,
    preparationTimeMinutes: doc.preparationTimeMinutes,
    rating: doc.rating,
    ...(allergySafety ? { allergySafety } : {}),
    ...(includeRaw ? { rawAttributes: doc.rawAttributes } : {}),
  };
}

function loadSafetyProfile(
  userId?: string
): Pick<UserSafetyProfile, "allergies" | "blockUnknownAllergens"> | undefined {
  if (!userId) return undefined;
  const user = findUserById(userId);
  if (!user) return undefined;
  return {
    allergies: user.safetyProfile.allergies,
    blockUnknownAllergens: user.safetyProfile.blockUnknownAllergens,
  };
}

export async function getCatalogFilters() {
  const restaurantFacets = listRestaurantFilterFacets();
  const menuFacets = listMenuFilterFacets();
  return {
    ...restaurantFacets,
    ...menuFacets,
  };
}

export async function listRestaurants(params: {
  q?: string;
  name?: string;
  location?: string;
  cuisine?: string;
  city?: string;
  area?: string;
  minRating?: number;
  maxDeliveryTime?: number;
  maxDeliveryFee?: number;
  openOnly?: boolean;
  sortBy: RestaurantSortOption;
  page: number;
  limit: number;
}) {
  const now = new Date();

  if (params.openOnly) {
    // Evaluate schedule-aware open status before slicing so pagination counts stay exact
    const { items: allDocs } = queryRestaurants({ ...params, paginate: false });
    const filtered = allDocs
      .map((doc) => serializeRestaurant(doc, now))
      .filter((item) => item.availability.isOpenNow);
    const totalItems = filtered.length;
    const start = (params.page - 1) * params.limit;
    return {
      items: filtered.slice(start, start + params.limit),
      page: params.page,
      limit: params.limit,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
    };
  }

  const { items: docs, totalItems } = queryRestaurants(params);
  return {
    items: docs.map((doc) => serializeRestaurant(doc, now)),
    page: params.page,
    limit: params.limit,
    totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
  };
}

export async function getRestaurantById(restaurantId: string) {
  const doc = findRestaurantById(restaurantId);
  if (!doc) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Restaurant not found.");
  }
  return serializeRestaurant(doc, new Date(), true);
}

export async function listMenuItems(
  params: {
    q?: string;
    restaurantId?: string;
    category?: string;
    dietary?: string;
    minPrice?: number;
    maxPrice?: number;
    minRating?: number;
    availableOnly?: boolean;
    safeForMe?: boolean;
    sortBy: MenuSortOption;
    page: number;
    limit: number;
  },
  userId?: string
) {
  const safetyProfile = loadSafetyProfile(userId);

  if (params.safeForMe && safetyProfile) {
    // Filter before pagination so totalItems/totalPages reflect the exact safe subset
    const { items: allDocs } = queryMenuItems({ ...params, paginate: false });
    const filtered = allDocs
      .map((doc) => serializeMenuItem(doc, safetyProfile))
      .filter((item) => {
        const status = item.allergySafety?.status;
        if (status === "BLOCKED") return false;
        if (status === "UNKNOWN_WARNING" && safetyProfile.blockUnknownAllergens) return false;
        return true;
      });
    const totalItems = filtered.length;
    const start = (params.page - 1) * params.limit;
    return {
      items: filtered.slice(start, start + params.limit),
      page: params.page,
      limit: params.limit,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
    };
  }

  const { items: docs, totalItems } = queryMenuItems(params);
  return {
    items: docs.map((doc) => serializeMenuItem(doc, safetyProfile)),
    page: params.page,
    limit: params.limit,
    totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / params.limit)),
  };
}

export async function getRestaurantMenu(
  restaurantId: string,
  params: {
    q?: string;
    category?: string;
    dietary?: string;
    minPrice?: number;
    maxPrice?: number;
    minRating?: number;
    availableOnly?: boolean;
    safeForMe?: boolean;
    sortBy: MenuSortOption;
    page: number;
    limit: number;
  },
  userId?: string
) {
  const restaurant = await getRestaurantById(restaurantId);
  const facets = listMenuFilterFacets(restaurantId);
  const menu = await listMenuItems({ ...params, restaurantId }, userId);

  return {
    restaurant: {
      id: restaurant.id,
      sourceId: restaurant.sourceId,
      name: restaurant.name,
      cuisines: restaurant.cuisines,
      city: restaurant.city,
      area: restaurant.area,
      rating: restaurant.rating,
      isOpen: restaurant.isOpen,
      availability: restaurant.availability,
      deliveryEstimate: restaurant.deliveryEstimate,
      deliveryFee: restaurant.deliveryFee,
      currency: restaurant.currency,
    },
    categories: facets.categories,
    dietaryTags: facets.dietaryTags,
    priceRange: facets.priceRange,
    ...menu,
  };
}

export async function getMenuItemById(itemId: string, userId?: string) {
  const doc = findMenuItemById(itemId);
  if (!doc) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Menu item not found.");
  }
  const safetyProfile = loadSafetyProfile(userId);
  return serializeMenuItem(doc, safetyProfile, true);
}

export async function createRestaurant(input: {
  sourceId: string;
  name: string;
  description?: string | null;
  cuisines?: string[];
  address?: string | null;
  city?: string | null;
  area?: string | null;
  rating?: number | null;
  ratingCount?: number | null;
  isOpen?: boolean;
  operatingHours?: OperatingHourEntry[];
  timeZone?: string | null;
  deliveryTimeMinMinutes?: number | null;
  deliveryTimeMaxMinutes?: number | null;
  deliveryFee?: number | null;
  currency?: string | null;
  rawAttributes?: Record<string, unknown> | null;
}) {
  if (findRestaurantBySourceId(input.sourceId)) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Restaurant with sourceId "${input.sourceId}" already exists.`
    );
  }
  const created = upsertRestaurantBySourceId(input);
  return serializeRestaurant(created, new Date(), true);
}

export async function updateRestaurant(
  restaurantId: string,
  updates: Partial<{
    name: string;
    description: string | null;
    cuisines: string[];
    address: string | null;
    city: string | null;
    area: string | null;
    rating: number | null;
    ratingCount: number | null;
    isOpen: boolean;
    operatingHours: OperatingHourEntry[];
    timeZone: string | null;
    deliveryTimeMinMinutes: number | null;
    deliveryTimeMaxMinutes: number | null;
    deliveryFee: number | null;
    currency: string | null;
    rawAttributes: Record<string, unknown> | null;
  }>
) {
  const existing = findRestaurantById(restaurantId);
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Restaurant not found.");
  }

  const minDel =
    updates.deliveryTimeMinMinutes !== undefined
      ? updates.deliveryTimeMinMinutes
      : existing.deliveryTimeMinMinutes;
  const maxDel =
    updates.deliveryTimeMaxMinutes !== undefined
      ? updates.deliveryTimeMaxMinutes
      : existing.deliveryTimeMaxMinutes;
  if (minDel !== null && maxDel !== null && maxDel < minDel) {
    throw new AppError(
      400,
      ERROR_CODES.VALIDATION_ERROR,
      "deliveryTimeMaxMinutes must be >= deliveryTimeMinMinutes."
    );
  }

  const updated = upsertRestaurantBySourceId({
    sourceId: existing.sourceId,
    name: updates.name ?? existing.name,
    description: updates.description !== undefined ? updates.description : existing.description,
    cuisines: updates.cuisines ?? existing.cuisines,
    address: updates.address !== undefined ? updates.address : existing.address,
    city: updates.city !== undefined ? updates.city : existing.city,
    area: updates.area !== undefined ? updates.area : existing.area,
    rating: updates.rating !== undefined ? updates.rating : existing.rating,
    ratingCount: updates.ratingCount !== undefined ? updates.ratingCount : existing.ratingCount,
    isOpen: updates.isOpen !== undefined ? updates.isOpen : existing.isOpen,
    operatingHours: updates.operatingHours ?? existing.operatingHours,
    timeZone: updates.timeZone !== undefined ? updates.timeZone : existing.timeZone,
    deliveryTimeMinMinutes: minDel,
    deliveryTimeMaxMinutes: maxDel,
    deliveryFee: updates.deliveryFee !== undefined ? updates.deliveryFee : existing.deliveryFee,
    currency: updates.currency !== undefined ? updates.currency : existing.currency,
    rawAttributes:
      updates.rawAttributes !== undefined ? updates.rawAttributes : existing.rawAttributes,
  });

  return serializeRestaurant(updated, new Date(), true);
}

export async function removeRestaurant(restaurantId: string): Promise<void> {
  if (!deleteRestaurantById(restaurantId)) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Restaurant not found.");
  }
}

export async function createMenuItem(
  restaurantId: string,
  input: {
    sourceId: string;
    name: string;
    description?: string | null;
    category?: string | null;
    price: number;
    currency?: string | null;
    isAvailable?: boolean;
    dietaryTags?: string[];
    allergens?: string[] | null;
    ingredients?: string[] | null;
    preparationTimeMinutes?: number | null;
    rating?: number | null;
    rawAttributes?: Record<string, unknown> | null;
  }
) {
  const restaurant = findRestaurantById(restaurantId);
  if (!restaurant) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Restaurant not found.");
  }
  if (findMenuItemBySourceId(input.sourceId)) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Menu item with sourceId "${input.sourceId}" already exists.`
    );
  }
  const created = upsertMenuItemBySourceId({
    ...input,
    restaurantId,
    allergens: input.allergens === undefined ? null : input.allergens,
    ingredients: input.ingredients === undefined ? null : input.ingredients,
  });
  return serializeMenuItem(created, undefined, true);
}

export async function updateMenuItem(
  itemId: string,
  updates: Partial<{
    name: string;
    description: string | null;
    category: string | null;
    price: number;
    currency: string | null;
    isAvailable: boolean;
    dietaryTags: string[];
    allergens: string[] | null;
    ingredients: string[] | null;
    preparationTimeMinutes: number | null;
    rating: number | null;
    rawAttributes: Record<string, unknown> | null;
  }>
) {
  const existing = findMenuItemById(itemId);
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Menu item not found.");
  }
  const updated = upsertMenuItemBySourceId({
    sourceId: existing.sourceId,
    restaurantId: existing.restaurantId,
    name: updates.name ?? existing.name,
    description: updates.description !== undefined ? updates.description : existing.description,
    category: updates.category !== undefined ? updates.category : existing.category,
    price: updates.price ?? existing.price,
    currency: updates.currency !== undefined ? updates.currency : existing.currency,
    isAvailable: updates.isAvailable !== undefined ? updates.isAvailable : existing.isAvailable,
    dietaryTags: updates.dietaryTags ?? existing.dietaryTags,
    allergens: updates.allergens !== undefined ? updates.allergens : existing.allergens,
    ingredients: updates.ingredients !== undefined ? updates.ingredients : existing.ingredients,
    preparationTimeMinutes:
      updates.preparationTimeMinutes !== undefined
        ? updates.preparationTimeMinutes
        : existing.preparationTimeMinutes,
    rating: updates.rating !== undefined ? updates.rating : existing.rating,
    rawAttributes:
      updates.rawAttributes !== undefined ? updates.rawAttributes : existing.rawAttributes,
  });
  return serializeMenuItem(updated, undefined, true);
}

export async function removeMenuItem(itemId: string): Promise<void> {
  if (!deleteMenuItemById(itemId)) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Menu item not found.");
  }
}

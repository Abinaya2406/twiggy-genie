import { ERROR_CODES, type GuardrailSummary } from "@twiggy-genie/shared";
import {
  clearUserCart,
  findCartByUserId,
  findMenuItemById,
  findMenuItemsByIds,
  findRestaurantById,
  findUserById,
  recordGuardrailEvent,
  saveCart,
  type MenuItemRecord,
  type RestaurantRecord,
} from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import { evaluateGuardrailSummary } from "../../utils/guardrails.js";
import {
  calculateDeliveryEstimate,
  evaluateRestaurantOpenStatus,
  type DeliveryEstimate,
  type RestaurantAvailabilityStatus,
} from "../../utils/time.js";

export interface HydratedCartView {
  userId: string;
  restaurant: {
    id: string;
    name: string;
    isOpen: boolean;
    availability: RestaurantAvailabilityStatus;
    deliveryFee: number;
    currency: string | null;
    deliveryEstimate: DeliveryEstimate;
  } | null;
  items: Array<{
    menuItemId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    isAvailable: boolean;
    allergens: string[] | null;
    ingredients: string[] | null;
    notes?: string;
  }>;
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string | null;
  guardrails: GuardrailSummary;
}

export async function buildCartView(userId: string): Promise<HydratedCartView> {
  const user = findUserById(userId);
  if (!user) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found.");
  }

  const cart = findCartByUserId(userId);
  if (!cart || cart.items.length === 0 || !cart.restaurantId) {
    return {
      userId,
      restaurant: null,
      items: [],
      subtotal: 0,
      deliveryFee: 0,
      total: 0,
      currency: user.safetyProfile.budgetCurrency ?? null,
      guardrails: evaluateGuardrailSummary([], 0, user.safetyProfile),
    };
  }

  const restaurant = findRestaurantById(cart.restaurantId);
  const menuItems = findMenuItemsByIds(cart.items.map((item) => item.menuItemId));
  const itemMap = new Map<string, MenuItemRecord>(menuItems.map((doc) => [doc.id, doc]));

  const hydratedItems = cart.items
    .map((entry) => {
      const doc = itemMap.get(entry.menuItemId);
      if (!doc) return null;
      const lineTotal = Number((doc.price * entry.quantity).toFixed(2));
      return {
        menuItemId: doc.id,
        name: doc.name,
        unitPrice: doc.price,
        quantity: entry.quantity,
        lineTotal,
        isAvailable: doc.isAvailable,
        allergens: doc.allergens,
        ingredients: doc.ingredients,
        ...(entry.notes ? { notes: entry.notes } : {}),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const subtotal = Number(
    hydratedItems.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2)
  );
  const deliveryFee = Number((restaurant?.deliveryFee ?? 0).toFixed(2));
  const total = Number((subtotal + deliveryFee).toFixed(2));
  const currency =
    restaurant?.currency ??
    menuItems[0]?.currency ??
    user.safetyProfile.budgetCurrency ??
    null;

  const guardrails = evaluateGuardrailSummary(
    hydratedItems.map((item) => ({
      name: item.name,
      allergens: item.allergens,
      ingredients: item.ingredients,
    })),
    total,
    user.safetyProfile
  );

  const now = new Date();
  const restaurantView = restaurant
    ? {
        id: restaurant.id,
        name: restaurant.name,
        isOpen: restaurant.isOpen,
        availability: evaluateRestaurantOpenStatus(
          {
            isOpen: restaurant.isOpen,
            operatingHours: restaurant.operatingHours,
            timeZone: restaurant.timeZone ?? undefined,
          },
          now
        ),
        deliveryFee,
        currency: restaurant.currency ?? currency,
        deliveryEstimate: calculateDeliveryEstimate(
          restaurant.deliveryTimeMinMinutes,
          restaurant.deliveryTimeMaxMinutes,
          now
        ),
      }
    : null;

  return {
    userId,
    restaurant: restaurantView,
    items: hydratedItems,
    subtotal,
    deliveryFee,
    total,
    currency,
    guardrails,
  };
}

function ensureRestaurantOpen(restaurant: RestaurantRecord): void {
  const availability = evaluateRestaurantOpenStatus({
    isOpen: restaurant.isOpen,
    operatingHours: restaurant.operatingHours,
    timeZone: restaurant.timeZone ?? undefined,
  });
  if (!availability.isOpenNow) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Restaurant "${restaurant.name}" is currently closed.`,
      { availability }
    );
  }
}

export async function addItemToCart(
  userId: string,
  input: {
    menuItemId: string;
    quantity: number;
    notes?: string;
    replaceRestaurantCart?: boolean;
  }
): Promise<HydratedCartView> {
  const user = findUserById(userId);
  if (!user) throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found.");

  const menuItem = findMenuItemById(input.menuItemId);
  if (!menuItem) throw new AppError(404, ERROR_CODES.NOT_FOUND, "Menu item not found.");
  if (!menuItem.isAvailable) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `"${menuItem.name}" is currently unavailable.`
    );
  }

  const restaurant = findRestaurantById(menuItem.restaurantId);
  if (!restaurant) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Associated restaurant not found.");
  }
  ensureRestaurantOpen(restaurant);

  // Enforce allergy guardrail deterministically before mutating cart
  const itemCheck = evaluateGuardrailSummary(
    [{ name: menuItem.name, allergens: menuItem.allergens, ingredients: menuItem.ingredients }],
    null,
    user.safetyProfile
  );
  if (itemCheck.allergy.status === "BLOCKED") {
    recordGuardrailEvent({
      userId,
      action: "CART_ADD",
      ruleType: "ALLERGY",
      outcome: "BLOCKED",
      reason: itemCheck.allergy.message,
      metadata: {
        menuItemId: input.menuItemId,
        matchedAllergens: itemCheck.allergy.matchedAllergens,
      },
    });
    throw new AppError(422, ERROR_CODES.ALLERGY_BLOCKED, itemCheck.allergy.message, {
      allergy: itemCheck.allergy,
    });
  }
  if (
    itemCheck.allergy.status === "UNKNOWN_WARNING" &&
    user.safetyProfile.blockUnknownAllergens
  ) {
    recordGuardrailEvent({
      userId,
      action: "CART_ADD",
      ruleType: "UNKNOWN_ALLERGEN",
      outcome: "BLOCKED",
      reason: itemCheck.allergy.message,
      metadata: { menuItemId: input.menuItemId },
    });
    throw new AppError(422, ERROR_CODES.ALLERGY_METADATA_UNKNOWN, itemCheck.allergy.message, {
      allergy: itemCheck.allergy,
    });
  }

  const existingCart = findCartByUserId(userId);
  let targetItems = existingCart ? [...existingCart.items] : [];

  if (
    existingCart &&
    existingCart.restaurantId &&
    existingCart.items.length > 0 &&
    existingCart.restaurantId !== restaurant.id
  ) {
    if (!input.replaceRestaurantCart) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        "Your cart contains items from a different restaurant. Pass replaceRestaurantCart: true to start a new cart."
      );
    }
    targetItems = [];
  }

  const existingItem = targetItems.find((item) => item.menuItemId === menuItem.id);
  if (existingItem) {
    const nextQty = existingItem.quantity + input.quantity;
    if (nextQty > 50) {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Maximum quantity per item is 50.");
    }
    existingItem.quantity = nextQty;
    if (input.notes !== undefined) existingItem.notes = input.notes;
  } else {
    targetItems.push({
      menuItemId: menuItem.id,
      quantity: input.quantity,
      notes: input.notes ?? null,
    });
  }

  saveCart(userId, restaurant.id, targetItems);
  return buildCartView(userId);
}

export async function updateCartItem(
  userId: string,
  menuItemId: string,
  input: { quantity: number; notes?: string }
): Promise<HydratedCartView> {
  const cart = findCartByUserId(userId);
  if (!cart) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Cart not found.");
  }

  const items = [...cart.items];
  const idx = items.findIndex((item) => item.menuItemId === menuItemId);
  if (idx === -1) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Item not found in your cart.");
  }

  if (input.quantity === 0) {
    items.splice(idx, 1);
  } else {
    const menuItem = findMenuItemById(menuItemId);
    if (!menuItem || !menuItem.isAvailable) {
      throw new AppError(409, ERROR_CODES.CONFLICT, "Menu item is currently unavailable.");
    }
    const restaurant = findRestaurantById(menuItem.restaurantId);
    if (!restaurant) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, "Associated restaurant not found.");
    }
    ensureRestaurantOpen(restaurant);

    items[idx] = {
      ...items[idx],
      quantity: input.quantity,
      notes: input.notes !== undefined ? input.notes : items[idx].notes,
    };
  }

  saveCart(userId, items.length === 0 ? null : cart.restaurantId, items);
  return buildCartView(userId);
}

export async function removeCartItem(
  userId: string,
  menuItemId: string
): Promise<HydratedCartView> {
  return updateCartItem(userId, menuItemId, { quantity: 0 });
}

export async function clearCart(userId: string): Promise<HydratedCartView> {
  clearUserCart(userId);
  return buildCartView(userId);
}

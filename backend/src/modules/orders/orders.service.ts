import crypto from "node:crypto";
import { ERROR_CODES, type OrderStatus } from "@twiggy-genie/shared";
import {
  createOrderAndClearCart,
  findOrderById,
  findOrderByIdempotencyKey,
  findUserById,
  findUserOrderById,
  queryUserOrders,
  recordGuardrailEvent,
  updateOrderDeliveryAddress,
  updateOrderStatus,
} from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import { canTransitionOrderStatus, getAllowedNextOrderStatuses } from "../../utils/order-state.js";
import { buildCartView } from "../cart/cart.service.js";

function generateOrderNumber(): string {
  const short = crypto.randomBytes(3).toString("hex").toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  return `TWG-${stamp}-${short}`;
}

export async function previewOrder(userId: string) {
  const cart = await buildCartView(userId);
  if (!cart.restaurant || cart.items.length === 0) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Your cart is empty.");
  }

  const unavailableItems = cart.items.filter((item) => !item.isAvailable).map((i) => i.name);
  const canPlaceOrder =
    cart.restaurant.availability.isOpenNow &&
    unavailableItems.length === 0 &&
    cart.guardrails.allergy.status !== "BLOCKED" &&
    cart.guardrails.budget.status !== "EXCEEDED";

  return {
    restaurant: cart.restaurant,
    items: cart.items,
    subtotal: cart.subtotal,
    deliveryFee: cart.deliveryFee,
    total: cart.total,
    currency: cart.currency,
    guardrails: cart.guardrails,
    unavailableItems,
    requiresConfirmation: true,
    confirmationPrompt:
      "Review the itemized bill, restaurant status, delivery ETA, and safety checks, then resubmit with confirmOrder: true to place this order.",
    canPlaceOrder,
  };
}

export async function placeOrder(
  userId: string,
  input: {
    idempotencyKey: string;
    deliveryAddress: string;
    confirmOrder?: boolean;
    acknowledgeUnknownAllergens?: boolean;
  }
) {
  // Never place an order without explicit user confirmation
  if (input.confirmOrder !== true) {
    throw new AppError(
      422,
      ERROR_CODES.CONFIRMATION_REQUIRED,
      "Explicit user confirmation is required to place an order. Preview your order first, then pass confirmOrder: true."
    );
  }

  const existing = findOrderByIdempotencyKey(userId, input.idempotencyKey);
  if (existing) {
    return existing;
  }

  const user = findUserById(userId);
  if (!user) throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found.");

  const cart = await buildCartView(userId);
  if (!cart.restaurant || cart.items.length === 0) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Cannot place order with an empty cart.");
  }

  if (!cart.restaurant.availability.isOpenNow) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Restaurant "${cart.restaurant.name}" is currently closed.`
    );
  }

  const unavailable = cart.items.filter((item) => !item.isAvailable);
  if (unavailable.length > 0) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Unavailable item(s) in cart: ${unavailable.map((i) => i.name).join(", ")}.`
    );
  }

  if (cart.guardrails.allergy.status === "BLOCKED") {
    recordGuardrailEvent({
      userId,
      action: "ORDER_PLACE",
      ruleType: "ALLERGY",
      outcome: "BLOCKED",
      reason: cart.guardrails.allergy.message,
      metadata: { matchedAllergens: cart.guardrails.allergy.matchedAllergens },
    });
    throw new AppError(422, ERROR_CODES.ALLERGY_BLOCKED, cart.guardrails.allergy.message, {
      allergy: cart.guardrails.allergy,
    });
  }

  if (cart.guardrails.allergy.status === "UNKNOWN_WARNING") {
    if (user.safetyProfile.blockUnknownAllergens) {
      recordGuardrailEvent({
        userId,
        action: "ORDER_PLACE",
        ruleType: "UNKNOWN_ALLERGEN",
        outcome: "BLOCKED",
        reason: cart.guardrails.allergy.message,
      });
      throw new AppError(
        422,
        ERROR_CODES.ALLERGY_METADATA_UNKNOWN,
        cart.guardrails.allergy.message
      );
    }
    if (!input.acknowledgeUnknownAllergens) {
      throw new AppError(
        422,
        ERROR_CODES.CONFIRMATION_REQUIRED,
        "Some items lack allergen metadata. Set acknowledgeUnknownAllergens: true to proceed."
      );
    }
  }

  if (cart.guardrails.budget.status === "EXCEEDED") {
    recordGuardrailEvent({
      userId,
      action: "ORDER_PLACE",
      ruleType: "BUDGET",
      outcome: "BLOCKED",
      reason: cart.guardrails.budget.message,
      metadata: {
        projectedTotal: cart.total,
        budgetCapAmount: user.safetyProfile.budgetCapAmount,
      },
    });
    throw new AppError(422, ERROR_CODES.BUDGET_EXCEEDED, cart.guardrails.budget.message, {
      budget: cart.guardrails.budget,
    });
  }

  const nowIso = new Date().toISOString();
  return createOrderAndClearCart({
    orderNumber: generateOrderNumber(),
    userId,
    idempotencyKey: input.idempotencyKey,
    restaurantId: cart.restaurant.id,
    restaurantName: cart.restaurant.name,
    items: cart.items.map((item) => ({
      menuItemId: item.menuItemId,
      name: item.name,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
      ...(item.notes ? { notes: item.notes } : {}),
    })),
    subtotal: cart.subtotal,
    deliveryFee: cart.deliveryFee,
    total: cart.total,
    currency: cart.currency,
    estimatedDeliveryMinMinutes: cart.restaurant.deliveryEstimate.minMinutes,
    estimatedDeliveryMaxMinutes: cart.restaurant.deliveryEstimate.maxMinutes,
    estimatedArrivalMinAt: cart.restaurant.deliveryEstimate.estimatedArrivalMinAt,
    estimatedArrivalMaxAt: cart.restaurant.deliveryEstimate.estimatedArrivalMaxAt,
    deliveryAddress: input.deliveryAddress,
    statusHistory: [{ status: "PLACED", timestamp: nowIso, note: "Order placed" }],
    guardrailSnapshot: cart.guardrails,
    acknowledgedUnknownAllergens: Boolean(input.acknowledgeUnknownAllergens),
  });
}

export async function listUserOrders(userId: string, page: number, limit: number) {
  const { items, totalItems } = queryUserOrders(userId, page, limit);
  return {
    items,
    page,
    limit,
    totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / limit)),
  };
}

export async function getUserOrderById(userId: string, orderId: string) {
  const order = findUserOrderById(userId, orderId);
  if (!order) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Order not found.");
  }
  return order;
}

export async function getUserOrderTracking(userId: string, orderId: string) {
  const order = await getUserOrderById(userId, orderId);
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    status: order.status,
    statusHistory: order.statusHistory,
    allowedNextStatuses: getAllowedNextOrderStatuses(order.status),
    estimatedDeliveryMinMinutes: order.estimatedDeliveryMinMinutes,
    estimatedDeliveryMaxMinutes: order.estimatedDeliveryMaxMinutes,
    estimatedArrivalMinAt: order.estimatedArrivalMinAt,
    estimatedArrivalMaxAt: order.estimatedArrivalMaxAt,
    updatedAt: order.updatedAt,
  };
}

export async function editUserOrderAddress(
  userId: string,
  orderId: string,
  deliveryAddress: string
) {
  const order = findUserOrderById(userId, orderId);
  if (!order) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Order not found.");
  }
  if (order.status !== "PLACED" && order.status !== "CONFIRMED") {
    throw new AppError(
      409,
      ERROR_CODES.INVALID_ORDER_TRANSITION,
      `Delivery address cannot be changed while order status is "${order.status}".`
    );
  }

  const nextHistory = [
    ...order.statusHistory,
    {
      status: order.status,
      timestamp: new Date().toISOString(),
      note: "Delivery address updated by user",
    },
  ];
  return updateOrderDeliveryAddress(order.id, userId, deliveryAddress.trim(), nextHistory)!;
}

export async function cancelUserOrder(userId: string, orderId: string) {
  const order = findUserOrderById(userId, orderId);
  if (!order) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Order not found.");
  }
  if (!canTransitionOrderStatus(order.status, "CANCELLED")) {
    throw new AppError(
      409,
      ERROR_CODES.INVALID_ORDER_TRANSITION,
      `Order cannot be cancelled from status "${order.status}".`
    );
  }

  const nextHistory = [
    ...order.statusHistory,
    {
      status: "CANCELLED" as const,
      timestamp: new Date().toISOString(),
      note: "Cancelled by user",
    },
  ];
  return updateOrderStatus(order.id, "CANCELLED", nextHistory)!;
}

export async function adminUpdateOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
  note?: string
) {
  const order = findOrderById(orderId);
  if (!order) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Order not found.");
  }
  if (!canTransitionOrderStatus(order.status, nextStatus)) {
    throw new AppError(
      409,
      ERROR_CODES.INVALID_ORDER_TRANSITION,
      `Invalid status transition from "${order.status}" to "${nextStatus}".`
    );
  }

  const nextHistory = [
    ...order.statusHistory,
    {
      status: nextStatus,
      timestamp: new Date().toISOString(),
      ...(note ? { note } : {}),
    },
  ];
  return updateOrderStatus(order.id, nextStatus, nextHistory)!;
}

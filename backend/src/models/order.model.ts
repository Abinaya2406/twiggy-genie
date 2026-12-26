import crypto from "node:crypto";
import type { GuardrailSummary, OrderStatus, OrderStatusEvent } from "@twiggy-genie/shared";
import { getDatabase, runInTransaction } from "../config/database.js";
import { parseJsonValue } from "./json-helpers.js";

export interface OrderItemSnapshotRecord {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  notes?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  idempotencyKey: string;
  restaurantId: string;
  restaurantName: string;
  items: OrderItemSnapshotRecord[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string | null;
  estimatedDeliveryMinMinutes: number | null;
  estimatedDeliveryMaxMinutes: number | null;
  estimatedArrivalMinAt: string | null;
  estimatedArrivalMaxAt: string | null;
  deliveryAddress: string;
  status: OrderStatus;
  statusHistory: OrderStatusEvent[];
  guardrailSnapshot: GuardrailSummary;
  acknowledgedUnknownAllergens: boolean;
  createdAt: string;
  updatedAt: string;
}

interface OrderRow {
  id: string;
  order_number: string;
  user_id: string;
  idempotency_key: string;
  restaurant_id: string;
  restaurant_name: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
  currency: string | null;
  estimated_delivery_min_minutes: number | null;
  estimated_delivery_max_minutes: number | null;
  estimated_arrival_min_at: string | null;
  estimated_arrival_max_at: string | null;
  delivery_address: string;
  status: OrderStatus;
  status_history_json: string;
  guardrail_snapshot_json: string;
  acknowledged_unknown_allergens: number;
  created_at: string;
  updated_at: string;
}

interface OrderItemRow {
  menu_item_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  notes: string | null;
}

function hydrateOrder(row: OrderRow): OrderRecord {
  const db = getDatabase();
  const itemRows = db
    .prepare(
      "SELECT menu_item_id, name, unit_price, quantity, line_total, notes FROM order_items WHERE order_id = ?"
    )
    .all(row.id) as unknown as OrderItemRow[];

  return {
    id: row.id,
    orderNumber: row.order_number,
    userId: row.user_id,
    idempotencyKey: row.idempotency_key,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    items: itemRows.map((item) => ({
      menuItemId: item.menu_item_id,
      name: item.name,
      unitPrice: item.unit_price,
      quantity: item.quantity,
      lineTotal: item.line_total,
      ...(item.notes ? { notes: item.notes } : {}),
    })),
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    total: row.total,
    currency: row.currency,
    estimatedDeliveryMinMinutes: row.estimated_delivery_min_minutes,
    estimatedDeliveryMaxMinutes: row.estimated_delivery_max_minutes,
    estimatedArrivalMinAt: row.estimated_arrival_min_at,
    estimatedArrivalMaxAt: row.estimated_arrival_max_at,
    deliveryAddress: row.delivery_address,
    status: row.status,
    statusHistory: parseJsonValue<OrderStatusEvent[]>(row.status_history_json, []),
    guardrailSnapshot: parseJsonValue<GuardrailSummary>(
      row.guardrail_snapshot_json,
      {
        allergy: { status: "SAFE", matchedAllergens: [], message: "" },
        budget: {
          status: "NO_LIMIT_SET",
          projectedTotal: row.total,
          budgetCapAmount: null,
          currency: row.currency,
          message: "",
        },
        canProceedWithoutConfirmation: false,
      }
    ),
    acknowledgedUnknownAllergens: row.acknowledged_unknown_allergens === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function findOrderByIdempotencyKey(
  userId: string,
  idempotencyKey: string
): OrderRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM orders WHERE user_id = ? AND idempotency_key = ? LIMIT 1")
    .get(userId, idempotencyKey) as OrderRow | undefined;
  return row ? hydrateOrder(row) : null;
}

export function findOrderById(orderId: string): OrderRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM orders WHERE id = ? LIMIT 1")
    .get(orderId) as OrderRow | undefined;
  return row ? hydrateOrder(row) : null;
}

export function findUserOrderById(userId: string, orderId: string): OrderRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1")
    .get(orderId, userId) as OrderRow | undefined;
  return row ? hydrateOrder(row) : null;
}

export function queryUserOrders(
  userId: string,
  page: number,
  limit: number
): { items: OrderRecord[]; totalItems: number } {
  const db = getDatabase();
  const countRow = db
    .prepare("SELECT COUNT(*) AS count FROM orders WHERE user_id = ?")
    .get(userId) as { count: number };

  const offset = (page - 1) * limit;
  const rows = db
    .prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?")
    .all(userId, limit, offset) as unknown as OrderRow[];

  return {
    items: rows.map(hydrateOrder),
    totalItems: countRow.count,
  };
}

export function createOrderAndClearCart(input: {
  orderNumber: string;
  userId: string;
  idempotencyKey: string;
  restaurantId: string;
  restaurantName: string;
  items: OrderItemSnapshotRecord[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string | null;
  estimatedDeliveryMinMinutes: number | null;
  estimatedDeliveryMaxMinutes: number | null;
  estimatedArrivalMinAt: string | null;
  estimatedArrivalMaxAt: string | null;
  deliveryAddress: string;
  statusHistory: OrderStatusEvent[];
  guardrailSnapshot: GuardrailSummary;
  acknowledgedUnknownAllergens: boolean;
}): OrderRecord {
  return runInTransaction((db) => {
    const orderId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO orders (
        id, order_number, user_id, idempotency_key, restaurant_id, restaurant_name,
        subtotal, delivery_fee, total, currency,
        estimated_delivery_min_minutes, estimated_delivery_max_minutes,
        estimated_arrival_min_at, estimated_arrival_max_at,
        delivery_address, status, status_history_json, guardrail_snapshot_json,
        acknowledged_unknown_allergens, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?)`
    ).run(
      orderId,
      input.orderNumber,
      input.userId,
      input.idempotencyKey,
      input.restaurantId,
      input.restaurantName,
      input.subtotal,
      input.deliveryFee,
      input.total,
      input.currency,
      input.estimatedDeliveryMinMinutes,
      input.estimatedDeliveryMaxMinutes,
      input.estimatedArrivalMinAt,
      input.estimatedArrivalMaxAt,
      input.deliveryAddress,
      JSON.stringify(input.statusHistory),
      JSON.stringify(input.guardrailSnapshot),
      input.acknowledgedUnknownAllergens ? 1 : 0,
      now,
      now
    );

    const insertItem = db.prepare(
      `INSERT INTO order_items (
        id, order_id, menu_item_id, name, unit_price, quantity, line_total, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of input.items) {
      insertItem.run(
        crypto.randomUUID(),
        orderId,
        item.menuItemId,
        item.name,
        item.unitPrice,
        item.quantity,
        item.lineTotal,
        item.notes ?? null
      );
    }

    const cartRow = db
      .prepare("SELECT id FROM carts WHERE user_id = ? LIMIT 1")
      .get(input.userId) as { id: string } | undefined;
    if (cartRow) {
      db.prepare("DELETE FROM cart_items WHERE cart_id = ?").run(cartRow.id);
      db.prepare("UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE id = ?").run(
        now,
        cartRow.id
      );
    }

    return findOrderById(orderId)!;
  });
}

export function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  statusHistory: OrderStatusEvent[]
): OrderRecord | null {
  const db = getDatabase();
  db.prepare(
    "UPDATE orders SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?"
  ).run(status, JSON.stringify(statusHistory), new Date().toISOString(), orderId);
  return findOrderById(orderId);
}

export function updateOrderDeliveryAddress(
  orderId: string,
  userId: string,
  deliveryAddress: string,
  statusHistory: OrderStatusEvent[]
): OrderRecord | null {
  const db = getDatabase();
  const result = db
    .prepare(
      "UPDATE orders SET delivery_address = ?, status_history_json = ?, updated_at = ? WHERE id = ? AND user_id = ?"
    )
    .run(
      deliveryAddress,
      JSON.stringify(statusHistory),
      new Date().toISOString(),
      orderId,
      userId
    );
  if (Number(result.changes) === 0) return null;
  return findUserOrderById(userId, orderId);
}

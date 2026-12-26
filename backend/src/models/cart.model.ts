import crypto from "node:crypto";
import { getDatabase, runInTransaction } from "../config/database.js";

export interface CartItemRecord {
  menuItemId: string;
  quantity: number;
  notes: string | null;
}

export interface CartRecord {
  id: string;
  userId: string;
  restaurantId: string | null;
  items: CartItemRecord[];
  createdAt: string;
  updatedAt: string;
}

interface CartRow {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  created_at: string;
  updated_at: string;
}

interface CartItemRow {
  menu_item_id: string;
  quantity: number;
  notes: string | null;
}

export function findCartByUserId(userId: string): CartRecord | null {
  const db = getDatabase();
  const cartRow = db
    .prepare("SELECT * FROM carts WHERE user_id = ? LIMIT 1")
    .get(userId) as CartRow | undefined;
  if (!cartRow) return null;

  const itemRows = db
    .prepare("SELECT menu_item_id, quantity, notes FROM cart_items WHERE cart_id = ?")
    .all(cartRow.id) as unknown as CartItemRow[];

  return {
    id: cartRow.id,
    userId: cartRow.user_id,
    restaurantId: cartRow.restaurant_id,
    items: itemRows.map((row) => ({
      menuItemId: row.menu_item_id,
      quantity: row.quantity,
      notes: row.notes,
    })),
    createdAt: cartRow.created_at,
    updatedAt: cartRow.updated_at,
  };
}

export function saveCart(
  userId: string,
  restaurantId: string | null,
  items: Array<{ menuItemId: string; quantity: number; notes?: string | null }>
): CartRecord {
  return runInTransaction((db) => {
    const now = new Date().toISOString();
    const existing = db
      .prepare("SELECT id FROM carts WHERE user_id = ? LIMIT 1")
      .get(userId) as { id: string } | undefined;

    let cartId: string;
    if (!existing) {
      cartId = crypto.randomUUID();
      db.prepare(
        "INSERT INTO carts (id, user_id, restaurant_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
      ).run(cartId, userId, restaurantId, now, now);
    } else {
      cartId = existing.id;
      db.prepare("UPDATE carts SET restaurant_id = ?, updated_at = ? WHERE id = ?").run(
        restaurantId,
        now,
        cartId
      );
      db.prepare("DELETE FROM cart_items WHERE cart_id = ?").run(cartId);
    }

    const insertItem = db.prepare(
      "INSERT INTO cart_items (cart_id, menu_item_id, quantity, notes) VALUES (?, ?, ?, ?)"
    );
    for (const item of items) {
      insertItem.run(cartId, item.menuItemId, item.quantity, item.notes ?? null);
    }

    return findCartByUserId(userId)!;
  });
}

export function clearUserCart(userId: string): void {
  runInTransaction((db) => {
    const existing = db
      .prepare("SELECT id FROM carts WHERE user_id = ? LIMIT 1")
      .get(userId) as { id: string } | undefined;
    if (!existing) return;
    db.prepare("DELETE FROM cart_items WHERE cart_id = ?").run(existing.id);
    db.prepare("UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      existing.id
    );
  });
}

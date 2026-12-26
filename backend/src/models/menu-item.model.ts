import crypto from "node:crypto";
import { getDatabase } from "../config/database.js";
import {
  normalizeStringList,
  parseJsonArray,
  parseJsonValue,
  parseNullableJsonArray,
} from "./json-helpers.js";

export interface MenuItemRecord {
  id: string;
  sourceId: string;
  restaurantId: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  currency: string | null;
  isAvailable: boolean;
  dietaryTags: string[];
  /** `null` explicitly means unknown allergen metadata (never assumed safe). */
  allergens: string[] | null;
  /** `null` explicitly means missing ingredient metadata. */
  ingredients: string[] | null;
  preparationTimeMinutes: number | null;
  rating: number | null;
  rawAttributes: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

interface MenuItemRow {
  id: string;
  source_id: string;
  restaurant_id: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  currency: string | null;
  is_available: number;
  dietary_tags_json: string;
  allergens_json: string | null;
  ingredients_json: string | null;
  preparation_time_minutes: number | null;
  rating: number | null;
  raw_attributes_json: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(row: MenuItemRow): MenuItemRecord {
  return {
    id: row.id,
    sourceId: row.source_id,
    restaurantId: row.restaurant_id,
    name: row.name,
    description: row.description,
    category: row.category,
    price: row.price,
    currency: row.currency,
    isAvailable: row.is_available === 1,
    dietaryTags: parseJsonArray(row.dietary_tags_json),
    allergens: parseNullableJsonArray(row.allergens_json),
    ingredients: parseNullableJsonArray(row.ingredients_json),
    preparationTimeMinutes: row.preparation_time_minutes,
    rating: row.rating,
    rawAttributes: parseJsonValue<Record<string, unknown> | null>(
      row.raw_attributes_json,
      null
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function findMenuItemById(id: string): MenuItemRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM menu_items WHERE id = ? LIMIT 1")
    .get(id) as MenuItemRow | undefined;
  return row ? mapRow(row) : null;
}

export function findMenuItemsByIds(ids: string[]): MenuItemRecord[] {
  if (ids.length === 0) return [];
  const db = getDatabase();
  const placeholders = ids.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT * FROM menu_items WHERE id IN (${placeholders})`)
    .all(...ids) as unknown as MenuItemRow[];
  return rows.map(mapRow);
}

export function findMenuItemBySourceId(sourceId: string): MenuItemRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM menu_items WHERE source_id = ? LIMIT 1")
    .get(sourceId) as MenuItemRow | undefined;
  return row ? mapRow(row) : null;
}

export function upsertMenuItemBySourceId(input: {
  id?: string;
  sourceId: string;
  restaurantId: string;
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
}): MenuItemRecord {
  const db = getDatabase();
  const now = new Date().toISOString();
  const id = input.id?.trim() || crypto.randomUUID();
  const dietaryTags = normalizeStringList(input.dietaryTags ?? []);
  const allergensJson =
    input.allergens === null || input.allergens === undefined
      ? null
      : JSON.stringify(input.allergens.map((v) => v.trim()).filter(Boolean));
  const ingredientsJson =
    input.ingredients === null || input.ingredients === undefined
      ? null
      : JSON.stringify(input.ingredients.map((v) => v.trim()).filter(Boolean));
  const currency = input.currency ? input.currency.trim().toUpperCase() : null;

  db.prepare(
    `INSERT INTO menu_items (
      id, source_id, restaurant_id, name, description, category, price, currency,
      is_available, dietary_tags_json, allergens_json, ingredients_json,
      preparation_time_minutes, rating, raw_attributes_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_id) DO UPDATE SET
      restaurant_id = excluded.restaurant_id,
      name = excluded.name,
      description = excluded.description,
      category = excluded.category,
      price = excluded.price,
      currency = excluded.currency,
      is_available = excluded.is_available,
      dietary_tags_json = excluded.dietary_tags_json,
      allergens_json = excluded.allergens_json,
      ingredients_json = excluded.ingredients_json,
      preparation_time_minutes = excluded.preparation_time_minutes,
      rating = excluded.rating,
      raw_attributes_json = excluded.raw_attributes_json,
      updated_at = excluded.updated_at`
  ).run(
    id,
    input.sourceId.trim(),
    input.restaurantId,
    input.name.trim(),
    input.description ?? null,
    input.category ?? null,
    input.price,
    currency,
    input.isAvailable === false ? 0 : 1,
    JSON.stringify(dietaryTags),
    allergensJson,
    ingredientsJson,
    input.preparationTimeMinutes ?? null,
    input.rating ?? null,
    input.rawAttributes ? JSON.stringify(input.rawAttributes) : null,
    now,
    now
  );

  return findMenuItemBySourceId(input.sourceId.trim())!;
}

export type MenuSortOption = "price_asc" | "price_desc" | "rating_desc" | "name_asc";

export function deleteMenuItemById(id: string): boolean {
  const db = getDatabase();
  const result = db.prepare("DELETE FROM menu_items WHERE id = ?").run(id);
  return Number(result.changes) > 0;
}

export function listMenuFilterFacets(restaurantId?: string): {
  categories: string[];
  dietaryTags: string[];
  priceRange: { min: number | null; max: number | null };
} {
  const db = getDatabase();
  const where = restaurantId ? "WHERE restaurant_id = ?" : "";
  const args = restaurantId ? [restaurantId] : [];

  const rows = db
    .prepare(`SELECT category, dietary_tags_json, price FROM menu_items ${where}`)
    .all(...args) as Array<{
    category: string | null;
    dietary_tags_json: string;
    price: number;
  }>;

  const categories = new Set<string>();
  const dietaryTags = new Set<string>();
  let min: number | null = null;
  let max: number | null = null;

  for (const row of rows) {
    if (row.category?.trim()) categories.add(row.category.trim());
    for (const tag of parseJsonArray(row.dietary_tags_json)) {
      if (tag.trim()) dietaryTags.add(tag.trim());
    }
    if (min === null || row.price < min) min = row.price;
    if (max === null || row.price > max) max = row.price;
  }

  return {
    categories: Array.from(categories).sort((a, b) => a.localeCompare(b)),
    dietaryTags: Array.from(dietaryTags).sort((a, b) => a.localeCompare(b)),
    priceRange: { min, max },
  };
}

export function queryMenuItems(params: {
  q?: string;
  restaurantId?: string;
  category?: string;
  dietary?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  availableOnly?: boolean;
  sortBy?: MenuSortOption;
  page?: number;
  limit?: number;
  paginate?: boolean;
}): { items: MenuItemRecord[]; totalItems: number } {
  const db = getDatabase();
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (params.restaurantId) {
    clauses.push("restaurant_id = ?");
    args.push(params.restaurantId);
  }
  if (params.q) {
    const like = `%${params.q.trim().toLowerCase()}%`;
    clauses.push(
      "(LOWER(name) LIKE ? OR LOWER(COALESCE(description, '')) LIKE ? OR LOWER(COALESCE(category, '')) LIKE ?)"
    );
    args.push(like, like, like);
  }
  if (params.category) {
    clauses.push("LOWER(COALESCE(category, '')) LIKE ?");
    args.push(`%${params.category.trim().toLowerCase()}%`);
  }
  if (params.dietary) {
    clauses.push(
      "EXISTS (SELECT 1 FROM json_each(menu_items.dietary_tags_json) WHERE LOWER(value) = ?)"
    );
    args.push(params.dietary.trim().toLowerCase());
  }
  if (params.minPrice !== undefined) {
    clauses.push("price >= ?");
    args.push(params.minPrice);
  }
  if (params.maxPrice !== undefined) {
    clauses.push("price <= ?");
    args.push(params.maxPrice);
  }
  if (params.minRating !== undefined) {
    clauses.push("rating IS NOT NULL AND rating >= ?");
    args.push(params.minRating);
  }
  if (params.availableOnly) {
    clauses.push("is_available = 1");
  }

  let orderBy = "price ASC, name ASC";
  switch (params.sortBy) {
    case "price_desc":
      orderBy = "price DESC, name ASC";
      break;
    case "rating_desc":
      orderBy = "rating IS NULL ASC, rating DESC, price ASC";
      break;
    case "name_asc":
      orderBy = "name ASC";
      break;
    default:
      orderBy = "price ASC, name ASC";
      break;
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM menu_items ${where}`)
    .get(...args) as { count: number };

  if (params.paginate === false) {
    const rows = db
      .prepare(`SELECT * FROM menu_items ${where} ORDER BY ${orderBy}`)
      .all(...args) as unknown as MenuItemRow[];
    return {
      items: rows.map(mapRow),
      totalItems: countRow.count,
    };
  }

  const page = params.page ?? 1;
  const limit = params.limit ?? 20;
  const offset = (page - 1) * limit;
  const rows = db
    .prepare(`SELECT * FROM menu_items ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...args, limit, offset) as unknown as MenuItemRow[];

  return {
    items: rows.map(mapRow),
    totalItems: countRow.count,
  };
}

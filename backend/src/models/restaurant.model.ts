import crypto from "node:crypto";
import { getDatabase } from "../config/database.js";
import type { OperatingHourEntry } from "../utils/time.js";
import {
  normalizePreservingCaseList,
  parseJsonArray,
  parseJsonValue,
} from "./json-helpers.js";

export interface RestaurantRecord {
  id: string;
  sourceId: string;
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
  createdAt: string;
  updatedAt: string;
}

interface RestaurantRow {
  id: string;
  source_id: string;
  name: string;
  description: string | null;
  cuisines_json: string;
  address: string | null;
  city: string | null;
  area: string | null;
  rating: number | null;
  rating_count: number | null;
  is_open: number;
  operating_hours_json: string;
  time_zone: string | null;
  delivery_time_min_minutes: number | null;
  delivery_time_max_minutes: number | null;
  delivery_fee: number | null;
  currency: string | null;
  raw_attributes_json: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(row: RestaurantRow): RestaurantRecord {
  return {
    id: row.id,
    sourceId: row.source_id,
    name: row.name,
    description: row.description,
    cuisines: parseJsonArray(row.cuisines_json),
    address: row.address,
    city: row.city,
    area: row.area,
    rating: row.rating,
    ratingCount: row.rating_count,
    isOpen: row.is_open === 1,
    operatingHours: parseJsonValue<OperatingHourEntry[]>(row.operating_hours_json, []),
    timeZone: row.time_zone,
    deliveryTimeMinMinutes: row.delivery_time_min_minutes,
    deliveryTimeMaxMinutes: row.delivery_time_max_minutes,
    deliveryFee: row.delivery_fee,
    currency: row.currency,
    rawAttributes: parseJsonValue<Record<string, unknown> | null>(
      row.raw_attributes_json,
      null
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function findRestaurantById(id: string): RestaurantRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM restaurants WHERE id = ? LIMIT 1")
    .get(id) as RestaurantRow | undefined;
  return row ? mapRow(row) : null;
}

export function findRestaurantBySourceId(sourceId: string): RestaurantRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM restaurants WHERE source_id = ? LIMIT 1")
    .get(sourceId) as RestaurantRow | undefined;
  return row ? mapRow(row) : null;
}

export function upsertRestaurantBySourceId(input: {
  id?: string;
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
}): RestaurantRecord {
  const db = getDatabase();
  const now = new Date().toISOString();
  const id = input.id?.trim() || crypto.randomUUID();
  const cuisines = normalizePreservingCaseList(input.cuisines ?? []);
  const operatingHours = input.operatingHours ?? [];
  const currency = input.currency ? input.currency.trim().toUpperCase() : null;

  db.prepare(
    `INSERT INTO restaurants (
      id, source_id, name, description, cuisines_json, address, city, area,
      rating, rating_count, is_open, operating_hours_json, time_zone,
      delivery_time_min_minutes, delivery_time_max_minutes, delivery_fee,
      currency, raw_attributes_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      cuisines_json = excluded.cuisines_json,
      address = excluded.address,
      city = excluded.city,
      area = excluded.area,
      rating = excluded.rating,
      rating_count = excluded.rating_count,
      is_open = excluded.is_open,
      operating_hours_json = excluded.operating_hours_json,
      time_zone = excluded.time_zone,
      delivery_time_min_minutes = excluded.delivery_time_min_minutes,
      delivery_time_max_minutes = excluded.delivery_time_max_minutes,
      delivery_fee = excluded.delivery_fee,
      currency = excluded.currency,
      raw_attributes_json = excluded.raw_attributes_json,
      updated_at = excluded.updated_at`
  ).run(
    id,
    input.sourceId.trim(),
    input.name.trim(),
    input.description ?? null,
    JSON.stringify(cuisines),
    input.address ?? null,
    input.city ?? null,
    input.area ?? null,
    input.rating ?? null,
    input.ratingCount ?? null,
    input.isOpen === false ? 0 : 1,
    JSON.stringify(operatingHours),
    input.timeZone ?? null,
    input.deliveryTimeMinMinutes ?? null,
    input.deliveryTimeMaxMinutes ?? null,
    input.deliveryFee ?? null,
    currency,
    input.rawAttributes ? JSON.stringify(input.rawAttributes) : null,
    now,
    now
  );

  return findRestaurantBySourceId(input.sourceId.trim())!;
}

export type RestaurantSortOption =
  | "name_asc"
  | "rating_desc"
  | "delivery_time_asc"
  | "delivery_fee_asc";

export function deleteRestaurantById(id: string): boolean {
  const db = getDatabase();
  const result = db.prepare("DELETE FROM restaurants WHERE id = ?").run(id);
  return Number(result.changes) > 0;
}

export function listRestaurantFilterFacets(): {
  cuisines: string[];
  cities: string[];
  areas: string[];
} {
  const db = getDatabase();
  const rows = db
    .prepare("SELECT cuisines_json, city, area FROM restaurants")
    .all() as Array<{ cuisines_json: string; city: string | null; area: string | null }>;

  const cuisines = new Set<string>();
  const cities = new Set<string>();
  const areas = new Set<string>();

  for (const row of rows) {
    for (const c of parseJsonArray(row.cuisines_json)) {
      if (c.trim()) cuisines.add(c.trim());
    }
    if (row.city?.trim()) cities.add(row.city.trim());
    if (row.area?.trim()) areas.add(row.area.trim());
  }

  return {
    cuisines: Array.from(cuisines).sort((a, b) => a.localeCompare(b)),
    cities: Array.from(cities).sort((a, b) => a.localeCompare(b)),
    areas: Array.from(areas).sort((a, b) => a.localeCompare(b)),
  };
}

export function queryRestaurants(params: {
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
  sortBy?: RestaurantSortOption;
  page?: number;
  limit?: number;
  paginate?: boolean;
}): { items: RestaurantRecord[]; totalItems: number } {
  const db = getDatabase();
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (params.q) {
    const like = `%${params.q.trim().toLowerCase()}%`;
    clauses.push(
      "(LOWER(name) LIKE ? OR LOWER(cuisines_json) LIKE ? OR LOWER(COALESCE(area, '')) LIKE ? OR LOWER(COALESCE(city, '')) LIKE ? OR LOWER(COALESCE(address, '')) LIKE ?)"
    );
    args.push(like, like, like, like, like);
  }
  if (params.name) {
    clauses.push("LOWER(name) LIKE ?");
    args.push(`%${params.name.trim().toLowerCase()}%`);
  }
  if (params.location) {
    const loc = `%${params.location.trim().toLowerCase()}%`;
    clauses.push(
      "(LOWER(COALESCE(city, '')) LIKE ? OR LOWER(COALESCE(area, '')) LIKE ? OR LOWER(COALESCE(address, '')) LIKE ?)"
    );
    args.push(loc, loc, loc);
  }
  if (params.cuisine) {
    clauses.push("LOWER(cuisines_json) LIKE ?");
    args.push(`%${params.cuisine.trim().toLowerCase()}%`);
  }
  if (params.city) {
    clauses.push("LOWER(COALESCE(city, '')) = ?");
    args.push(params.city.trim().toLowerCase());
  }
  if (params.area) {
    clauses.push("LOWER(COALESCE(area, '')) LIKE ?");
    args.push(`%${params.area.trim().toLowerCase()}%`);
  }
  if (params.minRating !== undefined) {
    clauses.push("rating IS NOT NULL AND rating >= ?");
    args.push(params.minRating);
  }
  if (params.maxDeliveryTime !== undefined) {
    clauses.push(
      "COALESCE(delivery_time_max_minutes, delivery_time_min_minutes) IS NOT NULL AND COALESCE(delivery_time_max_minutes, delivery_time_min_minutes) <= ?"
    );
    args.push(params.maxDeliveryTime);
  }
  if (params.maxDeliveryFee !== undefined) {
    clauses.push("delivery_fee IS NOT NULL AND delivery_fee <= ?");
    args.push(params.maxDeliveryFee);
  }
  if (params.openOnly) {
    clauses.push("is_open = 1");
  }

  let orderBy = "name ASC";
  switch (params.sortBy) {
    case "rating_desc":
      orderBy = "rating IS NULL ASC, rating DESC, name ASC";
      break;
    case "delivery_time_asc":
      orderBy =
        "COALESCE(delivery_time_min_minutes, delivery_time_max_minutes) IS NULL ASC, COALESCE(delivery_time_min_minutes, delivery_time_max_minutes) ASC, name ASC";
      break;
    case "delivery_fee_asc":
      orderBy = "delivery_fee IS NULL ASC, delivery_fee ASC, name ASC";
      break;
    default:
      orderBy = "name ASC";
      break;
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM restaurants ${where}`)
    .get(...args) as { count: number };

  if (params.paginate === false) {
    const rows = db
      .prepare(`SELECT * FROM restaurants ${where} ORDER BY ${orderBy}`)
      .all(...args) as unknown as RestaurantRow[];
    return {
      items: rows.map(mapRow),
      totalItems: countRow.count,
    };
  }

  const page = params.page ?? 1;
  const limit = params.limit ?? 20;
  const offset = (page - 1) * limit;
  const rows = db
    .prepare(`SELECT * FROM restaurants ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...args, limit, offset) as unknown as RestaurantRow[];

  return {
    items: rows.map(mapRow),
    totalItems: countRow.count,
  };
}

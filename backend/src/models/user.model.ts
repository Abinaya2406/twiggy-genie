import crypto from "node:crypto";
import type { UserRole } from "@twiggy-genie/shared";
import { getDatabase } from "../config/database.js";
import { normalizeStringList, parseJsonArray } from "./json-helpers.js";

export interface UserSafetyProfileRecord {
  allergies: string[];
  dietaryPreferences: string[];
  budgetCapAmount: number | null;
  budgetCurrency: string | null;
  blockUnknownAllergens: boolean;
}

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  safetyProfile: UserSafetyProfileRecord;
  createdAt: string;
  updatedAt: string;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
  allergies_json: string;
  dietary_preferences_json: string;
  budget_cap_amount: number | null;
  budget_currency: string | null;
  block_unknown_allergens: number;
  created_at: string;
  updated_at: string;
}

function mapRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    name: row.name,
    role: row.role,
    safetyProfile: {
      allergies: parseJsonArray(row.allergies_json),
      dietaryPreferences: parseJsonArray(row.dietary_preferences_json),
      budgetCapAmount: row.budget_cap_amount,
      budgetCurrency: row.budget_currency,
      blockUnknownAllergens: row.block_unknown_allergens === 1,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function findUserByEmail(email: string): UserRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM users WHERE email = ? LIMIT 1")
    .get(email.trim().toLowerCase()) as UserRow | undefined;
  return row ? mapRow(row) : null;
}

export function findUserById(id: string): UserRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM users WHERE id = ? LIMIT 1")
    .get(id) as UserRow | undefined;
  return row ? mapRow(row) : null;
}

export function createUser(input: {
  email: string;
  passwordHash: string;
  name: string;
  role?: UserRole;
  safetyProfile?: Partial<UserSafetyProfileRecord>;
}): UserRecord {
  const db = getDatabase();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const allergies = normalizeStringList(input.safetyProfile?.allergies ?? []);
  const dietaryPreferences = normalizeStringList(input.safetyProfile?.dietaryPreferences ?? []);
  const budgetCurrency = input.safetyProfile?.budgetCurrency
    ? input.safetyProfile.budgetCurrency.trim().toUpperCase()
    : null;

  db.prepare(
    `INSERT INTO users (
      id, email, password_hash, name, role,
      allergies_json, dietary_preferences_json, budget_cap_amount, budget_currency,
      block_unknown_allergens, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.email.trim().toLowerCase(),
    input.passwordHash,
    input.name.trim(),
    input.role ?? "user",
    JSON.stringify(allergies),
    JSON.stringify(dietaryPreferences),
    input.safetyProfile?.budgetCapAmount ?? null,
    budgetCurrency,
    input.safetyProfile?.blockUnknownAllergens ? 1 : 0,
    now,
    now
  );

  return findUserById(id)!;
}

export function updateUserSafetyProfile(
  id: string,
  updates: {
    name?: string;
    email?: string;
    allergies?: string[];
    dietaryPreferences?: string[];
    budgetCapAmount?: number | null;
    budgetCurrency?: string | null;
    blockUnknownAllergens?: boolean;
  }
): UserRecord | null {
  const existing = findUserById(id);
  if (!existing) return null;

  const db = getDatabase();
  const now = new Date().toISOString();
  const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
  const nextEmail =
    updates.email !== undefined ? updates.email.trim().toLowerCase() : existing.email;
  const nextAllergies =
    updates.allergies !== undefined
      ? normalizeStringList(updates.allergies)
      : existing.safetyProfile.allergies;
  const nextDietary =
    updates.dietaryPreferences !== undefined
      ? normalizeStringList(updates.dietaryPreferences)
      : existing.safetyProfile.dietaryPreferences;
  const nextCap =
    updates.budgetCapAmount !== undefined
      ? updates.budgetCapAmount
      : existing.safetyProfile.budgetCapAmount;
  const nextCurrency =
    updates.budgetCurrency !== undefined
      ? updates.budgetCurrency
        ? updates.budgetCurrency.trim().toUpperCase()
        : null
      : existing.safetyProfile.budgetCurrency;
  const nextBlockUnknown =
    updates.blockUnknownAllergens !== undefined
      ? updates.blockUnknownAllergens
      : existing.safetyProfile.blockUnknownAllergens;

  db.prepare(
    `UPDATE users SET
      name = ?,
      email = ?,
      allergies_json = ?,
      dietary_preferences_json = ?,
      budget_cap_amount = ?,
      budget_currency = ?,
      block_unknown_allergens = ?,
      updated_at = ?
    WHERE id = ?`
  ).run(
    nextName,
    nextEmail,
    JSON.stringify(nextAllergies),
    JSON.stringify(nextDietary),
    nextCap,
    nextCurrency,
    nextBlockUnknown ? 1 : 0,
    now,
    id
  );

  return findUserById(id);
}

export function updateUserPasswordHash(id: string, passwordHash: string): boolean {
  const db = getDatabase();
  const result = db
    .prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
    .run(passwordHash, new Date().toISOString(), id);
  return Number(result.changes) > 0;
}

export function deleteUserById(id: string): boolean {
  const db = getDatabase();
  const result = db.prepare("DELETE FROM users WHERE id = ?").run(id);
  return Number(result.changes) > 0;
}

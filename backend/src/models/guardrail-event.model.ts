import crypto from "node:crypto";
import { getDatabase } from "../config/database.js";

export interface GuardrailEventInput {
  userId: string;
  action: "CART_ADD" | "CART_UPDATE" | "ORDER_PREVIEW" | "ORDER_PLACE";
  ruleType: "ALLERGY" | "UNKNOWN_ALLERGEN" | "BUDGET";
  outcome: "WARNING" | "BLOCKED";
  reason: string;
  metadata?: Record<string, unknown>;
}

export function recordGuardrailEvent(input: GuardrailEventInput): void {
  const db = getDatabase();
  db.prepare(
    `INSERT INTO guardrail_events (id, user_id, action, rule_type, outcome, reason, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    input.userId,
    input.action,
    input.ruleType,
    input.outcome,
    input.reason,
    input.metadata ? JSON.stringify(input.metadata) : null,
    new Date().toISOString()
  );
}

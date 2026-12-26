import crypto from "node:crypto";
import { getDatabase } from "../config/database.js";
import { parseJsonValue } from "./json-helpers.js";

export type StoredChatRole = "user" | "assistant" | "tool";

export interface StoredToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  pendingCheckout: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: StoredChatRole;
  content: string;
  toolName: string | null;
  toolCalls: StoredToolCall[] | null;
  toolResult: Record<string, unknown> | null;
  createdAt: string;
}

interface ConversationRow {
  id: string;
  user_id: string;
  title: string;
  pending_checkout_json: string | null;
  created_at: string;
  updated_at: string;
}

interface ChatMessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: StoredChatRole;
  content: string;
  tool_name: string | null;
  tool_calls_json: string | null;
  tool_result_json: string | null;
  created_at: string;
}

function mapConversation(row: ConversationRow): ConversationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    pendingCheckout: parseJsonValue<Record<string, unknown> | null>(
      row.pending_checkout_json,
      null
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: ChatMessageRow): StoredChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    userId: row.user_id,
    role: row.role,
    content: row.content,
    toolName: row.tool_name,
    toolCalls: parseJsonValue<StoredToolCall[] | null>(row.tool_calls_json, null),
    toolResult: parseJsonValue<Record<string, unknown> | null>(row.tool_result_json, null),
    createdAt: row.created_at,
  };
}

export function createConversation(userId: string, title: string): ConversationRecord {
  const db = getDatabase();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const trimmedTitle = title.trim().slice(0, 100) || "New Genie Chat";

  db.prepare(
    `INSERT INTO conversations (id, user_id, title, pending_checkout_json, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?)`
  ).run(id, userId, trimmedTitle, now, now);

  return findUserConversation(userId, id)!;
}

export function findUserConversation(
  userId: string,
  conversationId: string
): ConversationRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM conversations WHERE id = ? AND user_id = ? LIMIT 1")
    .get(conversationId, userId) as ConversationRow | undefined;
  return row ? mapConversation(row) : null;
}

export function listUserConversations(
  userId: string,
  page: number,
  limit: number
): { items: ConversationRecord[]; totalItems: number } {
  const db = getDatabase();
  const countRow = db
    .prepare("SELECT COUNT(*) AS count FROM conversations WHERE user_id = ?")
    .get(userId) as { count: number };

  const offset = (page - 1) * limit;
  const rows = db
    .prepare(
      "SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT ? OFFSET ?"
    )
    .all(userId, limit, offset) as unknown as ConversationRow[];

  return {
    items: rows.map(mapConversation),
    totalItems: countRow.count,
  };
}

export function setConversationPendingCheckout(
  userId: string,
  conversationId: string,
  pendingCheckout: Record<string, unknown> | null
): void {
  const db = getDatabase();
  db.prepare(
    "UPDATE conversations SET pending_checkout_json = ?, updated_at = ? WHERE id = ? AND user_id = ?"
  ).run(
    pendingCheckout ? JSON.stringify(pendingCheckout) : null,
    new Date().toISOString(),
    conversationId,
    userId
  );
}

export function deleteUserConversation(userId: string, conversationId: string): boolean {
  const db = getDatabase();
  const result = db
    .prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?")
    .run(conversationId, userId);
  return Number(result.changes) > 0;
}

export function appendChatMessage(input: {
  conversationId: string;
  userId: string;
  role: StoredChatRole;
  content: string;
  toolName?: string | null;
  toolCalls?: StoredToolCall[] | null;
  toolResult?: Record<string, unknown> | null;
}): StoredChatMessage {
  const db = getDatabase();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO chat_messages (
      id, conversation_id, user_id, role, content, tool_name, tool_calls_json, tool_result_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.conversationId,
    input.userId,
    input.role,
    input.content,
    input.toolName ?? null,
    input.toolCalls ? JSON.stringify(input.toolCalls) : null,
    input.toolResult ? JSON.stringify(input.toolResult) : null,
    now
  );

  db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?").run(
    now,
    input.conversationId,
    input.userId
  );

  const row = db
    .prepare("SELECT * FROM chat_messages WHERE id = ? LIMIT 1")
    .get(id) as unknown as ChatMessageRow;
  return mapMessage(row);
}

export function listConversationMessages(
  userId: string,
  conversationId: string,
  limit: number = 100
): StoredChatMessage[] {
  const db = getDatabase();
  const rows = db
    .prepare(
      `SELECT * FROM chat_messages
       WHERE conversation_id = ? AND user_id = ?
       ORDER BY created_at ASC, rowid ASC
       LIMIT ?`
    )
    .all(conversationId, userId, limit) as unknown as ChatMessageRow[];
  return rows.map(mapMessage);
}

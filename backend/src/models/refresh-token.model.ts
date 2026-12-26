import crypto from "node:crypto";
import { getDatabase } from "../config/database.js";

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  jti: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

interface RefreshTokenRow {
  id: string;
  user_id: string;
  jti: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

function mapRow(row: RefreshTokenRow): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    jti: row.jti,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

export function createRefreshToken(input: {
  userId: string;
  jti: string;
  tokenHash: string;
  expiresAt: Date;
}): RefreshTokenRecord {
  const db = getDatabase();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const expiresAtIso = input.expiresAt.toISOString();

  db.prepare(
    `INSERT INTO refresh_tokens (id, user_id, jti, token_hash, expires_at, revoked_at, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`
  ).run(id, input.userId, input.jti, input.tokenHash, expiresAtIso, now);

  return {
    id,
    userId: input.userId,
    jti: input.jti,
    tokenHash: input.tokenHash,
    expiresAt: expiresAtIso,
    revokedAt: null,
    createdAt: now,
  };
}

export function findRefreshToken(jti: string, userId: string): RefreshTokenRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM refresh_tokens WHERE jti = ? AND user_id = ? LIMIT 1")
    .get(jti, userId) as RefreshTokenRow | undefined;
  return row ? mapRow(row) : null;
}

export function revokeRefreshToken(jti: string, userId: string): void {
  const db = getDatabase();
  db.prepare(
    "UPDATE refresh_tokens SET revoked_at = ? WHERE jti = ? AND user_id = ? AND revoked_at IS NULL"
  ).run(new Date().toISOString(), jti, userId);
}

export function revokeAllUserRefreshTokens(userId: string): number {
  const db = getDatabase();
  const result = db
    .prepare(
      "UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL"
    )
    .run(new Date().toISOString(), userId);
  return Number(result.changes);
}

export function pruneExpiredRefreshTokens(): void {
  const db = getDatabase();
  db.prepare("DELETE FROM refresh_tokens WHERE expires_at <= ?").run(new Date().toISOString());
}

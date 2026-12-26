import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { initializeSchema } from "../models/schema.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Always resolve relative SQLITE_DB_PATH against the monorepo root so running from
// either the repo root or `backend/` (npm workspaces) opens the exact same SQLite file.
const REPO_ROOT = path.resolve(__dirname, "../../..");

const require = createRequire(import.meta.url);
const { DatabaseSync: SqliteDatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");

export type DatabaseHealthState = "connected" | "disconnected";

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string | null = null;

export function resolveDbPath(dbPath: string): string {
  if (dbPath === ":memory:") {
    return ":memory:";
  }
  return path.isAbsolute(dbPath) ? dbPath : path.resolve(REPO_ROOT, dbPath);
}

export function getDatabaseState(): DatabaseHealthState {
  return dbInstance ? "connected" : "disconnected";
}

export function getCurrentDatabasePath(): string | null {
  return currentDbPath;
}

export function getDatabase(): DatabaseSync {
  if (!dbInstance) {
    throw new Error("SQLite database is not initialized. Call connectDatabase() first.");
  }
  return dbInstance;
}

export function connectDatabase(customPath?: string): DatabaseSync {
  const targetPath = resolveDbPath(customPath ?? env.SQLITE_DB_PATH);

  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (dbInstance) {
    disconnectDatabase();
  }

  if (targetPath !== ":memory:") {
    const dir = path.dirname(targetPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new SqliteDatabaseSync(targetPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  if (targetPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }

  initializeSchema(db);

  dbInstance = db;
  currentDbPath = targetPath;

  logger.info("Connected to SQLite database", {
    path: targetPath === ":memory:" ? ":memory:" : targetPath,
  });
  return db;
}

export function disconnectDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentDbPath = null;
    logger.info("Disconnected from SQLite database");
  }
}

export function runInTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDatabase();
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn(db);
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // Ignore rollback error if transaction already closed
    }
    throw err;
  }
}

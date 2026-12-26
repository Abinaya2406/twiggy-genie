/**
 * Real competition dataset importer (SQLite).
 *
 * Usage:
 *   npm run inspect:dataset --workspace=backend
 *   npm run import:dataset --workspace=backend -- --config <path-to-mapping.json> [--dry-run]
 *
 * Important:
 * - Never invents restaurants or menu items.
 * - Requires an explicit mapping JSON created after inspecting the real files in `data/`.
 * - Logs and skips invalid/missing records cleanly and upserts idempotently by `source_id`.
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { logger } from "../config/logger.js";
import {
  findRestaurantBySourceId,
  upsertMenuItemBySourceId,
  upsertRestaurantBySourceId,
} from "../models/index.js";
import {
  DatasetMappingConfigSchema,
  getByPath,
  mapMenuItemRecord,
  mapRestaurantRecord,
} from "./dataset-mapper.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../../data");

function parseArgs(argv: string[]): { configPath: string | null; dryRun: boolean } {
  let configPath: string | null = null;
  let dryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--config" && argv[i + 1]) {
      configPath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (argv[i] === "--dry-run") {
      dryRun = true;
    }
  }
  return { configPath, dryRun };
}

function parseCsvLine(line: string, delimiter = ","): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

async function readRecords(
  filePath: string,
  collectionPath?: string
): Promise<Record<string, unknown>[]> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Dataset file not found: ${filePath}`);
  }
  const ext = path.extname(filePath).toLowerCase();

  if (ext === ".json") {
    const parsed = JSON.parse(await fs.promises.readFile(filePath, "utf8")) as unknown;
    const target =
      collectionPath && parsed && typeof parsed === "object"
        ? getByPath(parsed as Record<string, unknown>, collectionPath)
        : parsed;
    if (!Array.isArray(target)) {
      throw new Error(
        `JSON file "${filePath}" does not contain an array${collectionPath ? ` at "${collectionPath}"` : ""}.`
      );
    }
    return target.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item)
    );
  }

  if (ext === ".jsonl" || ext === ".ndjson") {
    const rows: Record<string, unknown>[] = [];
    const rl = readline.createInterface({
      input: fs.createReadStream(filePath, "utf8"),
      crlfDelay: Infinity,
    });
    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const obj = JSON.parse(trimmed) as unknown;
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        rows.push(obj as Record<string, unknown>);
      }
    }
    return rows;
  }

  if (ext === ".csv" || ext === ".tsv") {
    const delimiter = ext === ".tsv" ? "\t" : ",";
    const rows: Record<string, unknown>[] = [];
    let headers: string[] | null = null;
    const rl = readline.createInterface({
      input: fs.createReadStream(filePath, "utf8"),
      crlfDelay: Infinity,
    });
    for await (const line of rl) {
      if (!line.trim()) continue;
      if (!headers) {
        headers = parseCsvLine(line, delimiter).map((h) => h.trim());
        continue;
      }
      const values = parseCsvLine(line, delimiter);
      const obj: Record<string, unknown> = {};
      for (let i = 0; i < headers.length; i += 1) {
        obj[headers[i]] = values[i] ?? "";
      }
      rows.push(obj);
    }
    return rows;
  }

  throw new Error(`Unsupported dataset extension "${ext}" for file ${filePath}`);
}

async function main() {
  const { configPath, dryRun } = parseArgs(process.argv.slice(2));
  if (!configPath) {
    logger.error(
      "Missing --config <mapping.json>. Inspect data/ first using `npm run inspect:dataset`, then pass a verified field-mapping file."
    );
    process.exit(1);
  }
  if (!fs.existsSync(configPath)) {
    logger.error(`Mapping config file not found: ${configPath}`);
    process.exit(1);
  }

  const rawConfig = JSON.parse(await fs.promises.readFile(configPath, "utf8"));
  const config = DatasetMappingConfigSchema.parse(rawConfig);

  if (!config.restaurants && !config.menuItems) {
    logger.error("Mapping config must define at least one of `restaurants` or `menuItems`.");
    process.exit(1);
  }

  if (!dryRun) {
    connectDatabase();
  }

  const restaurantIdMap = new Map<string, string>();
  if (config.restaurants) {
    const filePath = path.resolve(DATA_DIR, config.restaurants.file);
    const records = await readRecords(filePath, config.restaurants.collectionPath);
    let valid = 0;
    let rejected = 0;

    for (let i = 0; i < records.length; i += 1) {
      const mapped = mapRestaurantRecord(records[i], config.restaurants);
      if (!mapped.ok) {
        rejected += 1;
        logger.warn("Skipped invalid restaurant row", { row: i + 1, reason: mapped.reason });
        continue;
      }
      valid += 1;
      if (!dryRun) {
        const doc = upsertRestaurantBySourceId(mapped.data);
        restaurantIdMap.set(mapped.data.sourceId, doc.id);
      } else {
        restaurantIdMap.set(mapped.data.sourceId, `dry-run:${mapped.data.sourceId}`);
      }
    }
    logger.info("Restaurant import finished", { total: records.length, valid, rejected, dryRun });
  }

  if (config.menuItems) {
    const filePath = path.resolve(DATA_DIR, config.menuItems.file);
    const records = await readRecords(filePath, config.menuItems.collectionPath);
    let valid = 0;
    let rejected = 0;

    for (let i = 0; i < records.length; i += 1) {
      const mapped = mapMenuItemRecord(records[i], config.menuItems);
      if (!mapped.ok) {
        rejected += 1;
        logger.warn("Skipped invalid menu item row", { row: i + 1, reason: mapped.reason });
        continue;
      }

      let resolvedRestaurantId = restaurantIdMap.get(mapped.data.restaurantSourceId);
      if (!resolvedRestaurantId && !dryRun) {
        const restaurant = findRestaurantBySourceId(mapped.data.restaurantSourceId);
        if (restaurant) {
          resolvedRestaurantId = restaurant.id;
          restaurantIdMap.set(mapped.data.restaurantSourceId, resolvedRestaurantId);
        }
      }

      if (!resolvedRestaurantId) {
        rejected += 1;
        logger.warn("Skipped menu item with unknown restaurantSourceId", {
          row: i + 1,
          sourceId: mapped.data.sourceId,
          restaurantSourceId: mapped.data.restaurantSourceId,
        });
        continue;
      }

      valid += 1;
      if (!dryRun) {
        const { restaurantSourceId: _unused, ...itemData } = mapped.data;
        upsertMenuItemBySourceId({ ...itemData, restaurantId: resolvedRestaurantId });
      }
    }
    logger.info("Menu item import finished", { total: records.length, valid, rejected, dryRun });
  }

  if (!dryRun) {
    disconnectDatabase();
  }
}

main().catch((err) => {
  logger.error("Dataset import failed", {
    error: err instanceof Error ? err.message : String(err),
  });
  disconnectDatabase();
  process.exit(1);
});

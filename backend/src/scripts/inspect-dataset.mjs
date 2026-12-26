/**
 * Zero-dependency competition dataset inspector.
 * Scans `data/` and prints exact file formats, record counts, field paths,
 * inferred types, and missing/null counts without modifying any dataset file.
 *
 * Usage (from repo root):
 *   node backend/src/scripts/inspect-dataset.mjs
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../../data");
const IGNORED_FILES = new Set(["README.md", ".gitkeep"]);
const MAX_SAMPLE_RECORDS = 50000;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getValueType(value) {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) {
    if (value.length === 0) return "array(empty)";
    const inner = new Set(value.slice(0, 10).map((item) => getValueType(item)));
    return `array<${Array.from(inner).sort().join("|")}>`;
  }
  return typeof value;
}

function recordFieldStats(stats, obj, prefix = "", depth = 0) {
  if (depth > 4 || obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    return;
  }
  for (const [key, value] of Object.entries(obj)) {
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    let entry = stats.get(fieldPath);
    if (!entry) {
      entry = { count: 0, nullOrEmpty: 0, types: new Set() };
      stats.set(fieldPath, entry);
    }
    entry.count += 1;
    const isEmpty = value === null || value === undefined || value === "";
    if (isEmpty) entry.nullOrEmpty += 1;
    entry.types.add(getValueType(value));

    if (value && typeof value === "object" && !Array.isArray(value)) {
      recordFieldStats(stats, value, fieldPath, depth + 1);
    } else if (Array.isArray(value) && value.length > 0 && typeof value[0] === "object" && value[0] !== null) {
      recordFieldStats(stats, value[0], `${fieldPath}[]`, depth + 1);
    }
  }
}

function parseCsvLine(line, delimiter = ",") {
  const fields = [];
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

function printFieldStats(stats, totalRecords) {
  if (stats.size === 0) {
    console.log("  (no object fields detected)");
    return;
  }
  const rows = Array.from(stats.entries()).sort(([a], [b]) => a.localeCompare(b));
  console.log(`  Fields (${rows.length}):`);
  for (const [field, info] of rows) {
    const missing = totalRecords - info.count + info.nullOrEmpty;
    const pct = totalRecords > 0 ? ((missing / totalRecords) * 100).toFixed(1) : "0.0";
    const types = Array.from(info.types).sort().join(" | ");
    console.log(`    - ${field}: ${types} (present: ${info.count}/${totalRecords}, null/empty/missing: ${pct}%)`);
  }
}

async function inspectJsonFile(filePath) {
  const raw = await fs.promises.readFile(filePath, "utf8");
  const parsed = JSON.parse(raw);

  if (Array.isArray(parsed)) {
    const stats = new Map();
    const limit = Math.min(parsed.length, MAX_SAMPLE_RECORDS);
    for (let i = 0; i < limit; i += 1) {
      recordFieldStats(stats, parsed[i]);
    }
    console.log(`  Top-level: array (total items: ${parsed.length}, inspected: ${limit})`);
    printFieldStats(stats, limit);
    return;
  }

  if (parsed && typeof parsed === "object") {
    const topKeys = Object.keys(parsed);
    console.log(`  Top-level: object (keys: ${topKeys.join(", ")})`);
    for (const key of topKeys) {
      const val = parsed[key];
      if (Array.isArray(val)) {
        const stats = new Map();
        const limit = Math.min(val.length, MAX_SAMPLE_RECORDS);
        for (let i = 0; i < limit; i += 1) {
          recordFieldStats(stats, val[i]);
        }
        console.log(`  Collection "${key}": array (total items: ${val.length}, inspected: ${limit})`);
        printFieldStats(stats, limit);
      } else {
        console.log(`  Key "${key}": ${getValueType(val)}`);
      }
    }
    return;
  }

  console.log(`  Top-level: ${getValueType(parsed)}`);
}

async function inspectJsonlFile(filePath) {
  const stats = new Map();
  let total = 0;
  let invalid = 0;
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, "utf8"),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    total += 1;
    if (total > MAX_SAMPLE_RECORDS) continue;
    try {
      const obj = JSON.parse(trimmed);
      recordFieldStats(stats, obj);
    } catch {
      invalid += 1;
    }
  }
  const inspected = Math.min(total, MAX_SAMPLE_RECORDS);
  console.log(`  Format: JSONL (total lines: ${total}, inspected: ${inspected}, parse errors: ${invalid})`);
  printFieldStats(stats, inspected);
}

async function inspectDelimitedFile(filePath, delimiter) {
  let headers = null;
  let totalRows = 0;
  const stats = new Map();
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, "utf8"),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    if (!headers) {
      headers = parseCsvLine(line, delimiter).map((h) => h.trim());
      for (const h of headers) {
        stats.set(h, { count: 0, nullOrEmpty: 0, types: new Set(["string"]) });
      }
      continue;
    }
    totalRows += 1;
    if (totalRows > MAX_SAMPLE_RECORDS) continue;
    const values = parseCsvLine(line, delimiter);
    for (let i = 0; i < headers.length; i += 1) {
      const entry = stats.get(headers[i]);
      const val = values[i];
      if (val !== undefined) entry.count += 1;
      if (val === undefined || val.trim() === "") entry.nullOrEmpty += 1;
    }
  }

  const inspected = Math.min(totalRows, MAX_SAMPLE_RECORDS);
  console.log(`  Format: ${delimiter === "\t" ? "TSV" : "CSV"} (rows: ${totalRows}, inspected: ${inspected})`);
  printFieldStats(stats, inspected);
}

function listDataFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_FILES.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listDataFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

async function main() {
  if (!fs.existsSync(DATA_DIR)) {
    console.error(`Dataset directory not found: ${DATA_DIR}`);
    process.exit(1);
  }

  const files = listDataFiles(DATA_DIR);
  if (files.length === 0) {
    console.log("No dataset files found in data/. Place the official competition dataset files in data/ and re-run.");
    process.exit(0);
  }

  console.log(`Found ${files.length} file(s) in data/:\n`);
  for (const filePath of files) {
    const relPath = path.relative(DATA_DIR, filePath);
    const stat = await fs.promises.stat(filePath);
    const ext = path.extname(filePath).toLowerCase();
    console.log(`[${relPath}] (${formatBytes(stat.size)})`);
    try {
      if (ext === ".json") {
        await inspectJsonFile(filePath);
      } else if (ext === ".jsonl" || ext === ".ndjson") {
        await inspectJsonlFile(filePath);
      } else if (ext === ".csv") {
        await inspectDelimitedFile(filePath, ",");
      } else if (ext === ".tsv") {
        await inspectDelimitedFile(filePath, "\t");
      } else {
        console.log(`  Unsupported extension "${ext || "(none)"}" — manual inspection needed.`);
      }
    } catch (err) {
      console.error(`  Failed to inspect ${relPath}:`, err instanceof Error ? err.message : String(err));
    }
    console.log("");
  }
}

main();


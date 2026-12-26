import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { connectDatabase, disconnectDatabase, resolveDbPath } from "../src/config/database.js";

describe("Express App Core Endpoints", () => {
  const app = createApp();

  afterEach(() => {
    disconnectDatabase();
  });

  it("returns degraded health when SQLite is not yet initialized", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.service).toBe("twiggy-genie-backend");
    expect(res.body.database.engine).toBe("sqlite");
    expect(res.body.database.state).toBe("disconnected");
    expect(res.body.status).toBe("degraded");
  });

  it("returns ok health when connected to SQLite", async () => {
    connectDatabase(":memory:");
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.database.engine).toBe("sqlite");
    expect(res.body.database.state).toBe("connected");
    expect(res.body.database.file).toBe(":memory:");
  });

  it("returns 404 standard error envelope for unknown routes", async () => {
    const res = await request(app).get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("returns 503 for DB-backed routes when SQLite is disconnected", async () => {
    const res = await request(app).get("/api/v1/catalog/restaurants");
    expect(res.status).toBe(503);
    expect(res.body.error).toBeDefined();
  });

  it("resolves relative SQLITE_DB_PATH consistently to repo root regardless of cwd", () => {
    const resolved = resolveDbPath("./backend/storage/twiggy_genie.sqlite");
    expect(resolved.endsWith(path.join("backend", "storage", "twiggy_genie.sqlite"))).toBe(true);
    expect(resolved).not.toContain(path.join("backend", "backend", "storage"));
    expect(resolveDbPath(":memory:")).toBe(":memory:");
  });
});

import path from "node:path";
import { Router } from "express";
import { getCurrentDatabasePath, getDatabaseState } from "../../config/database.js";
import { env } from "../../config/env.js";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  const databaseState = getDatabaseState();
  const isHealthy = databaseState === "connected";
  const dbPath = getCurrentDatabasePath();

  res.status(200).json({
    status: isHealthy ? "ok" : "degraded",
    service: "twiggy-genie-backend",
    environment: env.NODE_ENV,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    database: {
      engine: "sqlite",
      state: databaseState,
      file: dbPath ? (dbPath === ":memory:" ? ":memory:" : path.basename(dbPath)) : null,
    },
    ai: {
      provider: env.LLM_PROVIDER,
      configured:
        Boolean(env.LLM_API_KEY) && !env.LLM_API_KEY.startsWith("replace-with-"),
    },
  });
});

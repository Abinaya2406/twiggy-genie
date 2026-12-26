import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";

async function startServer(): Promise<void> {
  connectDatabase();

  const app = createApp();
  const server = app.listen(env.BACKEND_PORT, env.BACKEND_HOST, () => {
    logger.info("Twiggy Commerce Backend listening", {
      url: `http://${env.BACKEND_HOST}:${env.BACKEND_PORT}`,
      health: `http://${env.BACKEND_HOST}:${env.BACKEND_PORT}/health`,
      environment: env.NODE_ENV,
      database: "sqlite",
    });
  });

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}; shutting down gracefully`);
    server.close(() => {
      disconnectDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((err) => {
  logger.error("Fatal backend startup error", {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});

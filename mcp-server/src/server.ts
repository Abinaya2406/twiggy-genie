import { createMcpApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";

const { app, sessionManager } = createMcpApp();

const server = app.listen(env.MCP_PORT, env.MCP_HOST, () => {
  logger.info("Twiggy Genie MCP Server listening", {
    endpoint: `http://${env.MCP_HOST}:${env.MCP_PORT}${env.MCP_ENDPOINT_PATH}`,
    health: `http://${env.MCP_HOST}:${env.MCP_PORT}/health`,
    transport: "streamable-http",
    backendUrl: env.TWIGGY_BACKEND_URL,
  });
});

const shutdown = async (signal: string) => {
  logger.info(`Received ${signal}; shutting down MCP server`);
  await sessionManager.closeAll();
  server.close(() => process.exit(0));
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

import { env } from "./env.js";

type LogLevel = "debug" | "info" | "warn" | "error";

const PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function log(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  if (PRIORITY[level] < PRIORITY[env.LOG_LEVEL]) return;
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    service: "twiggy-genie-mcp",
    message,
    ...(meta ? { meta } : {}),
  });
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => log("debug", message, meta),
  info: (message: string, meta?: Record<string, unknown>) => log("info", message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => log("warn", message, meta),
  error: (message: string, meta?: Record<string, unknown>) => log("error", message, meta),
};

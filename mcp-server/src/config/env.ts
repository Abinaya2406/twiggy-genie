import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  MCP_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  MCP_HOST: z.string().min(1).default("localhost"),
  MCP_ENDPOINT_PATH: z.string().startsWith("/").default("/mcp"),
  MCP_SESSION_TTL_MS: z.coerce.number().int().min(1000).default(1_800_000),
  TWIGGY_BACKEND_URL: z.string().url().default("http://localhost:4000"),
  FRONTEND_ORIGIN: z.string().default("http://localhost:5173"),
  MCP_ALLOWED_HOSTS: z.string().default("localhost,127.0.0.1"),

  JWT_ACCESS_SECRET: z.string().default("dev-only-change-me-access-secret-minimum-32-chars"),
  JWT_ISSUER: z.string().min(1).default("twiggy-genie-backend"),
  JWT_AUDIENCE: z.string().min(1).default("twiggy-genie-clients"),
});

export type McpEnv = z.infer<typeof EnvSchema>;

export function loadEnv(overrides: NodeJS.ProcessEnv = process.env): McpEnv {
  const parsed = EnvSchema.safeParse(overrides);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid MCP environment configuration: ${details}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === "production") {
    if (
      env.JWT_ACCESS_SECRET.startsWith("dev-only-") ||
      env.JWT_ACCESS_SECRET.length < 32
    ) {
      throw new Error("JWT_ACCESS_SECRET must be a strong secret (>= 32 chars) in production.");
    }
  }
  return env;
}

export const env = loadEnv();

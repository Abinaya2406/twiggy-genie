import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load backend/.env first if present, then root .env without overwriting existing env vars
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const DEFAULT_SQLITE_PATH = path.resolve(__dirname, "../../storage/twiggy_genie.sqlite");

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  BACKEND_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  BACKEND_HOST: z.string().min(1).default("localhost"),
  FRONTEND_ORIGIN: z.string().default("http://localhost:5173"),
  MCP_ALLOWED_ORIGIN: z.string().default("http://localhost:4100"),
  MCP_SERVER_URL: z.string().url().default("http://localhost:4100/mcp"),

  SQLITE_DB_PATH: z.string().min(1).default(DEFAULT_SQLITE_PATH),

  JWT_ACCESS_SECRET: z.string().default("dev-only-change-me-access-secret-minimum-32-chars"),
  JWT_REFRESH_SECRET: z.string().default("dev-only-change-me-refresh-secret-minimum-32-chars"),
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().min(1).default("7d"),
  JWT_ISSUER: z.string().min(1).default("twiggy-genie-backend"),
  JWT_AUDIENCE: z.string().min(1).default("twiggy-genie-clients"),

  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(100),

  LLM_PROVIDER: z
    .enum(["gemini", "openai", "anthropic", "ollama", "compatible"])
    .default("gemini"),
  LLM_API_KEY: z.string().default(""),
  LLM_MODEL: z.string().default("gemini-2.5-flash"),
  LLM_BASE_URL: z.string().default(""),
  LLM_MAX_TOKENS: z.coerce.number().int().min(64).default(1024),
  LLM_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.2),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30_000),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(overrides: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(overrides);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const env = parsed.data;
  if (env.NODE_ENV === "production") {
    if (
      env.JWT_ACCESS_SECRET.startsWith("dev-only-") ||
      env.JWT_ACCESS_SECRET.length < 32
    ) {
      throw new Error("JWT_ACCESS_SECRET must be a strong secret (>= 32 chars) in production.");
    }
    if (
      env.JWT_REFRESH_SECRET.startsWith("dev-only-") ||
      env.JWT_REFRESH_SECRET.length < 32
    ) {
      throw new Error("JWT_REFRESH_SECRET must be a strong secret (>= 32 chars) in production.");
    }
  }

  return env;
}

export const env = loadEnv();

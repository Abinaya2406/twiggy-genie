import { ERROR_CODES } from "@twiggy-genie/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";
import { GeminiProvider } from "./gemini.provider.js";
import type { LlmProvider } from "./types.js";

let overrideProvider: LlmProvider | null = null;

/**
 * Allows injecting a custom or mock LlmProvider (e.g., in tests or future adapters).
 */
export function setLlmProviderOverride(provider: LlmProvider | null): void {
  overrideProvider = provider;
}

export function getLlmProvider(): LlmProvider {
  if (overrideProvider) {
    return overrideProvider;
  }

  switch (env.LLM_PROVIDER) {
    case "gemini":
      return new GeminiProvider({
        apiKey: env.LLM_API_KEY,
        model: env.LLM_MODEL,
        baseUrl: env.LLM_BASE_URL || undefined,
        timeoutMs: env.LLM_TIMEOUT_MS,
        maxTokens: env.LLM_MAX_TOKENS,
        temperature: env.LLM_TEMPERATURE,
      });
    default:
      throw new AppError(
        503,
        ERROR_CODES.INTERNAL_ERROR,
        `LLM provider "${env.LLM_PROVIDER}" is not yet implemented. Set LLM_PROVIDER=gemini or register an adapter in provider-factory.ts.`
      );
  }
}

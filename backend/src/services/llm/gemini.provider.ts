import crypto from "node:crypto";
import { ERROR_CODES } from "@twiggy-genie/shared";
import { AppError } from "../../utils/app-error.js";
import type {
  LlmGenerateInput,
  LlmGenerateOutput,
  LlmMessage,
  LlmProvider,
  LlmToolCall,
} from "./types.js";

const UNSUPPORTED_SCHEMA_KEYS = new Set([
  "$schema",
  "additionalProperties",
  "propertyNames",
  "$id",
  "$defs",
  "definitions",
]);

/**
 * Recursively strips JSON Schema fields rejected by Gemini's functionDeclarations schema parser.
 */
export function sanitizeSchemaForGemini(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return { type: "object", properties: {} };
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (UNSUPPORTED_SCHEMA_KEYS.has(key)) continue;

    if (key === "properties" && value && typeof value === "object" && !Array.isArray(value)) {
      const props: Record<string, unknown> = {};
      for (const [propName, propSchema] of Object.entries(value as Record<string, unknown>)) {
        props[propName] = sanitizeSchemaForGemini(propSchema);
      }
      out[key] = props;
    } else if (key === "items" && value && typeof value === "object" && !Array.isArray(value)) {
      out[key] = sanitizeSchemaForGemini(value);
    } else if (key === "default") {
      // Gemini schema subset does not accept arbitrary `default` metadata
      continue;
    } else {
      out[key] = value;
    }
  }

  if (!out.type && out.properties) {
    out.type = "object";
  }
  return out;
}

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

function toGeminiContents(messages: LlmMessage[]): GeminiContent[] {
  const contents: GeminiContent[] = [];

  for (const msg of messages) {
    if (msg.role === "user") {
      contents.push({ role: "user", parts: [{ text: msg.content }] });
    } else if (msg.role === "assistant") {
      const parts: GeminiPart[] = [];
      if (msg.content) {
        parts.push({ text: msg.content });
      }
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        for (const tc of msg.toolCalls) {
          parts.push({ functionCall: { name: tc.name, args: tc.args } });
        }
      }
      if (parts.length > 0) {
        contents.push({ role: "model", parts });
      }
    } else if (msg.role === "tool") {
      const last = contents[contents.length - 1];
      const part: GeminiPart = {
        functionResponse: {
          name: msg.toolName,
          response: msg.result,
        },
      };
      if (last && last.role === "user" && last.parts.every((p) => p.functionResponse)) {
        last.parts.push(part);
      } else {
        contents.push({ role: "user", parts: [part] });
      }
    }
  }

  return contents;
}

export function parseGeminiResponse(payload: unknown): LlmGenerateOutput {
  const candidates =
    payload && typeof payload === "object" && "candidates" in payload
      ? (payload as { candidates?: Array<{ content?: { parts?: GeminiPart[] } }> }).candidates
      : undefined;

  const parts = candidates?.[0]?.content?.parts ?? [];
  const textParts: string[] = [];
  const toolCalls: LlmToolCall[] = [];

  for (const part of parts) {
    if (typeof part.text === "string" && part.text.length > 0) {
      textParts.push(part.text);
    }
    if (part.functionCall && typeof part.functionCall.name === "string") {
      toolCalls.push({
        id: crypto.randomUUID(),
        name: part.functionCall.name,
        args:
          part.functionCall.args && typeof part.functionCall.args === "object"
            ? part.functionCall.args
            : {},
      });
    }
  }

  return {
    text: textParts.join("\n").trim(),
    toolCalls,
  };
}

export interface GeminiProviderOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxTokens?: number;
  temperature?: number;
}

export class GeminiProvider implements LlmProvider {
  public readonly name = "gemini";
  public readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly defaultMaxTokens: number;
  private readonly defaultTemperature: number;

  constructor(options: GeminiProviderOptions) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim() || "gemini-2.5-flash";
    this.baseUrl = (
      options.baseUrl?.trim() || "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.defaultMaxTokens = options.maxTokens ?? 1024;
    this.defaultTemperature = options.temperature ?? 0.2;
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    if (!this.apiKey || this.apiKey.startsWith("replace-with-")) {
      throw new AppError(
        503,
        ERROR_CODES.INTERNAL_ERROR,
        "Gemini API key is not configured. Set a valid LLM_API_KEY in .env to enable Genie AI chat."
      );
    }

    const endpoint = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const body = {
      systemInstruction: {
        parts: [{ text: input.systemInstruction }],
      },
      contents: toGeminiContents(input.messages),
      ...(input.tools.length > 0
        ? {
            tools: [
              {
                functionDeclarations: input.tools.map((tool) => ({
                  name: tool.name,
                  description: tool.description,
                  parameters: sanitizeSchemaForGemini(tool.inputSchema),
                })),
              },
            ],
          }
        : {}),
      generationConfig: {
        temperature: input.temperature ?? this.defaultTemperature,
        maxOutputTokens: input.maxTokens ?? this.defaultMaxTokens,
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          (payload as { error?: { message?: string } }).error?.message
            ? String((payload as { error: { message: string } }).error.message)
            : `Gemini API request failed with HTTP ${response.status}.`;
        throw new AppError(502, ERROR_CODES.INTERNAL_ERROR, `AI provider error: ${message}`);
      }

      return parseGeminiResponse(payload);
    } catch (err) {
      if (err instanceof AppError) throw err;
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? `AI provider timed out after ${this.timeoutMs}ms.`
          : `Failed to reach Gemini AI provider: ${err instanceof Error ? err.message : String(err)}`;
      throw new AppError(502, ERROR_CODES.INTERNAL_ERROR, msg);
    } finally {
      clearTimeout(timer);
    }
  }
}

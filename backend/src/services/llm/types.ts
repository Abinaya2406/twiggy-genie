export interface LlmToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LlmToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export type LlmMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: LlmToolCall[] }
  | {
      role: "tool";
      toolName: string;
      toolCallId: string;
      result: Record<string, unknown>;
    };

export interface LlmGenerateInput {
  systemInstruction: string;
  messages: LlmMessage[];
  tools: LlmToolDefinition[];
  temperature?: number;
  maxTokens?: number;
}

export interface LlmGenerateOutput {
  text: string;
  toolCalls: LlmToolCall[];
}

/**
 * Provider-agnostic LLM interface.
 * Gemini is implemented first; additional providers (openai, anthropic, ollama, compatible)
 * can implement this exact interface and plug into provider-factory.ts.
 */
export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  generate(input: LlmGenerateInput): Promise<LlmGenerateOutput>;
}

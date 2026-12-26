import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ERROR_CODES } from "@twiggy-genie/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";
import type { LlmToolDefinition } from "../llm/types.js";

let overrideMcpUrl: string | null = null;

export function setMcpServerUrlOverride(url: string | null): void {
  overrideMcpUrl = url;
}

export interface McpToolExecutionResult {
  isError: boolean;
  data: Record<string, unknown>;
}

export interface McpBridgeSession {
  tools: LlmToolDefinition[];
  callTool(name: string, args: Record<string, unknown>): Promise<McpToolExecutionResult>;
  close(): Promise<void>;
}

/**
 * Opens an isolated Streamable HTTP MCP client session scoped strictly
 * to the authenticated user's Bearer access token.
 */
export async function connectUserMcpBridge(accessToken: string): Promise<McpBridgeSession> {
  const mcpUrl = overrideMcpUrl ?? env.MCP_SERVER_URL;
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });

  const client = new Client({
    name: "twiggy-genie-chatbot",
    version: "0.1.0",
  });

  try {
    await client.connect(transport);
    const listed = await client.listTools();
    const tools: LlmToolDefinition[] = listed.tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: (tool.inputSchema ?? { type: "object", properties: {} }) as Record<
        string,
        unknown
      >,
    }));

    return {
      tools,
      async callTool(name: string, args: Record<string, unknown>) {
        const res = await client.callTool({ name, arguments: args });
        const first = Array.isArray(res.content) ? res.content[0] : undefined;
        const text = first && "text" in first ? String(first.text) : "{}";
        let parsed: Record<string, unknown>;
        try {
          const json = JSON.parse(text) as unknown;
          parsed =
            json && typeof json === "object" && !Array.isArray(json)
              ? (json as Record<string, unknown>)
              : { value: json };
        } catch {
          parsed = { ok: !res.isError, message: text };
        }
        return {
          isError: Boolean(res.isError),
          data: parsed,
        };
      },
      async close() {
        await client.close().catch(() => {});
      },
    };
  } catch (err) {
    await client.close().catch(() => {});
    throw new AppError(
      503,
      ERROR_CODES.INTERNAL_ERROR,
      `Unable to connect to Twiggy MCP server at ${mcpUrl}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

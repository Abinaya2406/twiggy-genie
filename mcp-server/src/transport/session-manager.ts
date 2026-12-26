import crypto from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { TwiggyBackendClient } from "../client/twiggy-client.js";
import { logger } from "../config/logger.js";
import { createTwiggyMcpServer } from "../tools/register-tools.js";

export interface ManagedMcpSession {
  sessionId: string;
  userId: string;
  transport: StreamableHTTPServerTransport;
  server: McpServer;
  lastActivityAt: number;
}

export class McpSessionManager {
  private readonly sessions = new Map<string, ManagedMcpSession>();
  private readonly ttlMs: number;
  private readonly backendUrl: string;
  private readonly cleanupTimer: NodeJS.Timeout;

  constructor(options: { backendUrl: string; ttlMs: number }) {
    this.backendUrl = options.backendUrl;
    this.ttlMs = options.ttlMs;
    this.cleanupTimer = setInterval(() => {
      void this.pruneExpiredSessions();
    }, Math.min(options.ttlMs, 60_000));
    this.cleanupTimer.unref();
  }

  getActiveSessionCount(): number {
    return this.sessions.size;
  }

  getSession(sessionId: string): ManagedMcpSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    session.lastActivityAt = Date.now();
    return session;
  }

  async createSession(auth: {
    userId: string;
    accessToken: string;
  }): Promise<ManagedMcpSession> {
    const sessionId = crypto.randomUUID();
    const client = new TwiggyBackendClient(this.backendUrl, auth.accessToken);
    const server = createTwiggyMcpServer(client);

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => sessionId,
      onsessioninitialized: (initializedId) => {
        logger.info("MCP session initialized", {
          sessionId: initializedId,
          userId: auth.userId,
        });
      },
    });

    const session: ManagedMcpSession = {
      sessionId,
      userId: auth.userId,
      transport,
      server,
      lastActivityAt: Date.now(),
    };

    transport.onclose = () => {
      this.sessions.delete(sessionId);
      logger.info("MCP session closed", { sessionId, userId: auth.userId });
    };

    this.sessions.set(sessionId, session);
    await server.connect(transport);
    return session;
  }

  async closeSession(sessionId: string): Promise<boolean> {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    this.sessions.delete(sessionId);
    await session.transport.close();
    await session.server.close();
    return true;
  }

  async pruneExpiredSessions(): Promise<void> {
    const cutoff = Date.now() - this.ttlMs;
    for (const [sessionId, session] of this.sessions.entries()) {
      if (session.lastActivityAt < cutoff) {
        logger.info("Closing expired MCP session", { sessionId, userId: session.userId });
        await this.closeSession(sessionId);
      }
    }
  }

  async closeAll(): Promise<void> {
    clearInterval(this.cleanupTimer);
    for (const sessionId of Array.from(this.sessions.keys())) {
      await this.closeSession(sessionId);
    }
  }
}

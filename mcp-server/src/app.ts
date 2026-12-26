import cors from "cors";
import express from "express";
import helmet from "helmet";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { verifyMcpAccessToken } from "./auth/jwt.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { McpSessionManager } from "./transport/session-manager.js";

export interface McpAppOptions {
  backendUrl?: string;
  endpointPath?: string;
  sessionTtlMs?: number;
  allowedHosts?: string[];
}

export function createMcpApp(options: McpAppOptions = {}) {
  const endpointPath = options.endpointPath ?? env.MCP_ENDPOINT_PATH;
  const backendUrl = options.backendUrl ?? env.TWIGGY_BACKEND_URL;
  const sessionTtlMs = options.sessionTtlMs ?? env.MCP_SESSION_TTL_MS;
  const allowedHosts = new Set(
    (options.allowedHosts ?? env.MCP_ALLOWED_HOSTS.split(","))
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
  const allowedOrigins = new Set(
    env.FRONTEND_ORIGIN.split(",")
      .map((o) => o.trim())
      .filter(Boolean)
  );

  const sessionManager = new McpSessionManager({ backendUrl, ttlMs: sessionTtlMs });
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      exposedHeaders: ["mcp-session-id"],
      allowedHeaders: ["Content-Type", "Authorization", "mcp-session-id", "mcp-protocol-version"],
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  // Lightweight host header check to protect against DNS rebinding attacks
  function isAllowedHost(hostHeader: string | undefined): boolean {
    if (!hostHeader) return true;
    const hostname = hostHeader.split(":")[0].trim().toLowerCase();
    return allowedHosts.has(hostname);
  }

  app.get("/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      service: "twiggy-genie-mcp-server",
      transport: "streamable-http",
      endpoint: endpointPath,
      backendUrl,
      activeSessions: sessionManager.getActiveSessionCount(),
      timestamp: new Date().toISOString(),
    });
  });

  // POST /mcp — initialization + JSON-RPC requests
  app.post(endpointPath, async (req, res) => {
    if (!isAllowedHost(req.headers.host)) {
      res.status(403).json({
        jsonrpc: "2.0",
        error: { code: -32000, message: "Forbidden: invalid Host header." },
        id: null,
      });
      return;
    }

    let auth;
    try {
      auth = verifyMcpAccessToken(req.headers.authorization);
    } catch (err) {
      res.status(401).json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: err instanceof Error ? err.message : "Unauthorized.",
        },
        id: null,
      });
      return;
    }

    const sessionIdHeader = req.headers["mcp-session-id"];
    const sessionId = typeof sessionIdHeader === "string" ? sessionIdHeader : undefined;

    try {
      if (sessionId) {
        const existing = sessionManager.getSession(sessionId);
        if (!existing) {
          res.status(404).json({
            jsonrpc: "2.0",
            error: { code: -32004, message: "MCP session not found or expired." },
            id: null,
          });
          return;
        }
        // Strict user-ownership check: prevent cross-user session reuse
        if (existing.userId !== auth.userId) {
          res.status(403).json({
            jsonrpc: "2.0",
            error: {
              code: -32003,
              message: "Forbidden: session belongs to a different authenticated user.",
            },
            id: null,
          });
          return;
        }
        await existing.transport.handleRequest(req, res, req.body);
        return;
      }

      if (!isInitializeRequest(req.body)) {
        res.status(400).json({
          jsonrpc: "2.0",
          error: {
            code: -32000,
            message: "Bad Request: missing mcp-session-id header for non-initialization request.",
          },
          id: null,
        });
        return;
      }

      const session = await sessionManager.createSession({
        userId: auth.userId,
        accessToken: auth.accessToken,
      });
      await session.transport.handleRequest(req, res, req.body);
    } catch (err) {
      logger.error("Error handling MCP POST request", {
        error: err instanceof Error ? err.message : String(err),
      });
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal MCP server error." },
          id: null,
        });
      }
    }
  });

  // GET /mcp — SSE stream for server-initiated notifications
  app.get(endpointPath, async (req, res) => {
    if (!isAllowedHost(req.headers.host)) {
      res.status(403).json({ error: "Forbidden: invalid Host header." });
      return;
    }

    let auth;
    try {
      auth = verifyMcpAccessToken(req.headers.authorization);
    } catch {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }

    const sessionId = req.headers["mcp-session-id"];
    if (typeof sessionId !== "string") {
      res.status(400).json({ error: "Missing mcp-session-id header." });
      return;
    }

    const existing = sessionManager.getSession(sessionId);
    if (!existing) {
      res.status(404).json({ error: "MCP session not found or expired." });
      return;
    }
    if (existing.userId !== auth.userId) {
      res.status(403).json({ error: "Forbidden: session belongs to a different user." });
      return;
    }

    await existing.transport.handleRequest(req, res);
  });

  // DELETE /mcp — terminate authenticated session
  app.delete(endpointPath, async (req, res) => {
    if (!isAllowedHost(req.headers.host)) {
      res.status(403).json({ error: "Forbidden: invalid Host header." });
      return;
    }

    let auth;
    try {
      auth = verifyMcpAccessToken(req.headers.authorization);
    } catch {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }

    const sessionId = req.headers["mcp-session-id"];
    if (typeof sessionId !== "string") {
      res.status(400).json({ error: "Missing mcp-session-id header." });
      return;
    }

    const existing = sessionManager.getSession(sessionId);
    if (!existing) {
      res.status(404).json({ error: "MCP session not found or expired." });
      return;
    }
    if (existing.userId !== auth.userId) {
      res.status(403).json({ error: "Forbidden: session belongs to a different user." });
      return;
    }

    await existing.transport.handleRequest(req, res);
    await sessionManager.closeSession(sessionId);
  });

  return { app, sessionManager };
}

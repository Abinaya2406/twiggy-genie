import jwt from "jsonwebtoken";
import type { UserRole } from "@twiggy-genie/shared";
import { env } from "../config/env.js";

export interface McpAuthContext {
  userId: string;
  email: string;
  role: UserRole;
  accessToken: string;
}

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader || !authorizationHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authorizationHeader.slice("Bearer ".length).trim();
  return token || null;
}

export function verifyMcpAccessToken(authorizationHeader: string | undefined): McpAuthContext {
  const token = extractBearerToken(authorizationHeader);
  if (!token) {
    throw new Error("Missing Bearer access token in Authorization header.");
  }

  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
  });

  if (
    typeof decoded === "string" ||
    decoded.tokenType !== "access" ||
    typeof decoded.sub !== "string" ||
    typeof decoded.email !== "string" ||
    (decoded.role !== "user" && decoded.role !== "admin")
  ) {
    throw new Error("Invalid access token claims.");
  }

  return {
    userId: decoded.sub,
    email: decoded.email,
    role: decoded.role,
    accessToken: token,
  };
}

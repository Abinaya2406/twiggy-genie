import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { ERROR_CODES, type ApiErrorResponse } from "@twiggy-genie/shared";
import { logger } from "../config/logger.js";
import { AppError } from "../utils/app-error.js";

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(
    new AppError(404, ERROR_CODES.NOT_FOUND, `Route not found: ${req.method} ${req.originalUrl}`)
  );
};

function isSqliteConstraintError(err: unknown): { isConstraint: boolean; isUnique: boolean } {
  if (typeof err !== "object" || err === null) {
    return { isConstraint: false, isUnique: false };
  }
  const message = err instanceof Error ? err.message : "";
  const code = "errcode" in err ? Number((err as { errcode?: unknown }).errcode) : NaN;
  const codeStr = "code" in err ? String((err as { code?: unknown }).code) : "";

  const isUnique =
    codeStr.includes("SQLITE_CONSTRAINT_UNIQUE") ||
    message.includes("UNIQUE constraint failed");
  const isConstraint =
    isUnique ||
    code === 19 ||
    codeStr.startsWith("SQLITE_CONSTRAINT") ||
    message.includes("CHECK constraint failed") ||
    message.includes("FOREIGN KEY constraint failed") ||
    message.includes("NOT NULL constraint failed");

  return { isConstraint, isUnique };
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let statusCode = 500;
  let payload: ApiErrorResponse = {
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: "An unexpected internal error occurred.",
    },
  };

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    payload = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    };
  } else if (err instanceof ZodError) {
    statusCode = 400;
    payload = {
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: "Validation error.",
        details: {
          issues: err.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
    };
  } else {
    const sqlite = isSqliteConstraintError(err);
    if (sqlite.isUnique) {
      statusCode = 409;
      payload = {
        error: {
          code: ERROR_CODES.CONFLICT,
          message: "A record with that unique value already exists.",
        },
      };
    } else if (sqlite.isConstraint) {
      statusCode = 400;
      payload = {
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: "Database constraint validation failed.",
        },
      };
    } else if (err instanceof SyntaxError && "body" in err) {
      statusCode = 400;
      payload = {
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: "Malformed JSON request body.",
        },
      };
    }
  }

  if (statusCode >= 500) {
    logger.error("Unhandled request error", {
      method: req.method,
      path: req.originalUrl,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  res.status(statusCode).json(payload);
};

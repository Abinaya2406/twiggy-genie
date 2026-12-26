import type { NextFunction, Request, Response } from "express";
import { ERROR_CODES } from "@twiggy-genie/shared";
import { getDatabaseState } from "../config/database.js";
import { AppError } from "../utils/app-error.js";

export function requireDatabaseConnection(
  _req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (getDatabaseState() !== "connected") {
    next(
      new AppError(
        503,
        ERROR_CODES.INTERNAL_ERROR,
        "SQLite database is not initialized."
      )
    );
    return;
  }
  next();
}

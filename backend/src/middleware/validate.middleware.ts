import type { NextFunction, Request, Response } from "express";
import { type ZodTypeAny, ZodError } from "zod";
import { ERROR_CODES } from "@twiggy-genie/shared";
import { AppError } from "../utils/app-error.js";

export interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function validateRequest(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        next(
          new AppError(400, ERROR_CODES.VALIDATION_ERROR, "Request validation failed.", {
            issues: err.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          })
        );
        return;
      }
      next(err);
    }
  };
}


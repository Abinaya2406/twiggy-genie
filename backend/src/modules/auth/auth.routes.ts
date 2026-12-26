import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireDatabaseConnection } from "../../middleware/database.middleware.js";
import { authRateLimiter } from "../../middleware/rate-limit.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import * as authController from "./auth.controller.js";
import {
  changePasswordSchema,
  deleteAccountSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  updatePreferencesSchema,
  updateProfileSchema,
} from "./auth.validation.js";

export const authRouter = Router();

authRouter.use(requireDatabaseConnection);

authRouter.post(
  "/register",
  authRateLimiter,
  validateRequest({ body: registerSchema }),
  asyncHandler(authController.register)
);

authRouter.post(
  "/login",
  authRateLimiter,
  validateRequest({ body: loginSchema }),
  asyncHandler(authController.login)
);

authRouter.post(
  "/refresh",
  authRateLimiter,
  validateRequest({ body: refreshSchema }),
  asyncHandler(authController.refresh)
);

authRouter.post(
  "/logout",
  requireAuth,
  validateRequest({ body: refreshSchema }),
  asyncHandler(authController.logout)
);

authRouter.post(
  "/logout-all",
  requireAuth,
  asyncHandler(authController.logoutAll)
);

authRouter.get("/me", requireAuth, asyncHandler(authController.me));

authRouter.patch(
  "/me",
  requireAuth,
  validateRequest({ body: updateProfileSchema }),
  asyncHandler(authController.updateProfile)
);

authRouter.patch(
  "/me/preferences",
  requireAuth,
  validateRequest({ body: updatePreferencesSchema }),
  asyncHandler(authController.updatePreferences)
);

authRouter.post(
  "/change-password",
  requireAuth,
  validateRequest({ body: changePasswordSchema }),
  asyncHandler(authController.changePassword)
);

authRouter.delete(
  "/me",
  requireAuth,
  validateRequest({ body: deleteAccountSchema }),
  asyncHandler(authController.deleteAccount)
);

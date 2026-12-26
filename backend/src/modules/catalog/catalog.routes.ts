import { Router } from "express";
import { optionalAuth, requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { requireDatabaseConnection } from "../../middleware/database.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import * as catalogController from "./catalog.controller.js";
import {
  createMenuItemSchema,
  createRestaurantSchema,
  menuItemParamsSchema,
  menuQuerySchema,
  restaurantMenuQuerySchema,
  restaurantParamsSchema,
  restaurantQuerySchema,
  updateMenuItemSchema,
  updateRestaurantSchema,
} from "./catalog.validation.js";

export const catalogRouter = Router();

catalogRouter.use(requireDatabaseConnection);

// Filter facets derived from live SQLite dataset rows (empty when no dataset is imported)
catalogRouter.get("/filters", asyncHandler(catalogController.getFilters));

// Public restaurant discovery & search
catalogRouter.get(
  "/restaurants",
  validateRequest({ query: restaurantQuerySchema }),
  asyncHandler(catalogController.getRestaurants)
);

catalogRouter.get(
  "/restaurants/:restaurantId",
  validateRequest({ params: restaurantParamsSchema }),
  asyncHandler(catalogController.getRestaurant)
);

catalogRouter.get(
  "/restaurants/:restaurantId/menu",
  optionalAuth,
  validateRequest({ params: restaurantParamsSchema, query: restaurantMenuQuerySchema }),
  asyncHandler(catalogController.getRestaurantMenu)
);

// Public menu search & smart filtering
catalogRouter.get(
  "/menu",
  optionalAuth,
  validateRequest({ query: menuQuerySchema }),
  asyncHandler(catalogController.getMenuItems)
);

catalogRouter.get(
  "/menu/:itemId",
  optionalAuth,
  validateRequest({ params: menuItemParamsSchema }),
  asyncHandler(catalogController.getMenuItem)
);

// Admin catalog management (role === "admin" required)
catalogRouter.post(
  "/restaurants",
  requireAuth,
  requireRole("admin"),
  validateRequest({ body: createRestaurantSchema }),
  asyncHandler(catalogController.createRestaurant)
);

catalogRouter.patch(
  "/restaurants/:restaurantId",
  requireAuth,
  requireRole("admin"),
  validateRequest({ params: restaurantParamsSchema, body: updateRestaurantSchema }),
  asyncHandler(catalogController.updateRestaurant)
);

catalogRouter.delete(
  "/restaurants/:restaurantId",
  requireAuth,
  requireRole("admin"),
  validateRequest({ params: restaurantParamsSchema }),
  asyncHandler(catalogController.deleteRestaurant)
);

catalogRouter.post(
  "/restaurants/:restaurantId/menu",
  requireAuth,
  requireRole("admin"),
  validateRequest({ params: restaurantParamsSchema, body: createMenuItemSchema }),
  asyncHandler(catalogController.createMenuItem)
);

catalogRouter.patch(
  "/menu/:itemId",
  requireAuth,
  requireRole("admin"),
  validateRequest({ params: menuItemParamsSchema, body: updateMenuItemSchema }),
  asyncHandler(catalogController.updateMenuItem)
);

catalogRouter.delete(
  "/menu/:itemId",
  requireAuth,
  requireRole("admin"),
  validateRequest({ params: menuItemParamsSchema }),
  asyncHandler(catalogController.deleteMenuItem)
);

import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireDatabaseConnection } from "../../middleware/database.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import * as cartController from "./cart.controller.js";
import {
  addCartItemSchema,
  cartItemParamsSchema,
  updateCartItemSchema,
} from "./cart.validation.js";

export const cartRouter = Router();

cartRouter.use(requireDatabaseConnection, requireAuth);

cartRouter.get("/", asyncHandler(cartController.getCart));

cartRouter.post(
  "/items",
  validateRequest({ body: addCartItemSchema }),
  asyncHandler(cartController.addItem)
);

cartRouter.patch(
  "/items/:menuItemId",
  validateRequest({ params: cartItemParamsSchema, body: updateCartItemSchema }),
  asyncHandler(cartController.updateItem)
);

cartRouter.delete(
  "/items/:menuItemId",
  validateRequest({ params: cartItemParamsSchema }),
  asyncHandler(cartController.removeItem)
);

cartRouter.delete("/", asyncHandler(cartController.clear));


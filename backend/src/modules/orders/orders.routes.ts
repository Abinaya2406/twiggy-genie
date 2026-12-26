import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";
import { requireDatabaseConnection } from "../../middleware/database.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import * as ordersController from "./orders.controller.js";
import {
  listOrdersQuerySchema,
  orderParamsSchema,
  placeOrderSchema,
  updateOrderDetailsSchema,
  updateOrderStatusSchema,
} from "./orders.validation.js";

export const ordersRouter = Router();

ordersRouter.use(requireDatabaseConnection, requireAuth);

ordersRouter.post("/preview", asyncHandler(ordersController.preview));

ordersRouter.post(
  "/",
  validateRequest({ body: placeOrderSchema }),
  asyncHandler(ordersController.create)
);

ordersRouter.get(
  "/",
  validateRequest({ query: listOrdersQuerySchema }),
  asyncHandler(ordersController.list)
);

ordersRouter.get(
  "/:orderId/tracking",
  validateRequest({ params: orderParamsSchema }),
  asyncHandler(ordersController.tracking)
);

ordersRouter.get(
  "/:orderId",
  validateRequest({ params: orderParamsSchema }),
  asyncHandler(ordersController.getOne)
);

ordersRouter.patch(
  "/:orderId",
  validateRequest({ params: orderParamsSchema, body: updateOrderDetailsSchema }),
  asyncHandler(ordersController.updateDetails)
);

ordersRouter.post(
  "/:orderId/cancel",
  validateRequest({ params: orderParamsSchema }),
  asyncHandler(ordersController.cancel)
);

ordersRouter.patch(
  "/:orderId/status",
  requireRole("admin"),
  validateRequest({ params: orderParamsSchema, body: updateOrderStatusSchema }),
  asyncHandler(ordersController.adminUpdateStatus)
);


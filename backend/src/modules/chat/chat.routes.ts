import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireDatabaseConnection } from "../../middleware/database.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import * as chatController from "./chat.controller.js";
import {
  conversationParamsSchema,
  listConversationsQuerySchema,
  sendMessageSchema,
} from "./chat.validation.js";

export const chatRouter = Router();

chatRouter.use(requireDatabaseConnection, requireAuth);

chatRouter.post(
  "/messages",
  validateRequest({ body: sendMessageSchema }),
  asyncHandler(chatController.sendMessage)
);

chatRouter.get(
  "/conversations",
  validateRequest({ query: listConversationsQuerySchema }),
  asyncHandler(chatController.listConversations)
);

chatRouter.get(
  "/conversations/:conversationId",
  validateRequest({ params: conversationParamsSchema }),
  asyncHandler(chatController.getConversation)
);

chatRouter.delete(
  "/conversations/:conversationId",
  validateRequest({ params: conversationParamsSchema }),
  asyncHandler(chatController.deleteConversation)
);

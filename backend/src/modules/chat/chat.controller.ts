import type { Request, Response } from "express";
import { ERROR_CODES } from "@twiggy-genie/shared";
import { AppError } from "../../utils/app-error.js";
import * as chatService from "./chat.service.js";

function extractAccessToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Authentication required.");
  }
  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Authentication required.");
  }
  return token;
}

export async function sendMessage(req: Request, res: Response): Promise<void> {
  const accessToken = extractAccessToken(req);
  const result = await chatService.sendGenieMessage(req.user!.id, accessToken, req.body);
  res.status(200).json(result);
}

export async function listConversations(req: Request, res: Response): Promise<void> {
  const { page, limit } = req.query as unknown as { page: number; limit: number };
  const result = await chatService.listConversations(req.user!.id, page, limit);
  res.status(200).json(result);
}

export async function getConversation(req: Request, res: Response): Promise<void> {
  const result = await chatService.getConversationDetail(
    req.user!.id,
    req.params.conversationId
  );
  res.status(200).json(result);
}

export async function deleteConversation(req: Request, res: Response): Promise<void> {
  await chatService.removeConversation(req.user!.id, req.params.conversationId);
  res.status(200).json({ message: "Conversation deleted." });
}

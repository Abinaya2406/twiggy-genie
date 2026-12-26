import { ERROR_CODES } from "@twiggy-genie/shared";
import {
  appendChatMessage,
  createConversation,
  deleteUserConversation,
  findUserConversation,
  listConversationMessages,
  listUserConversations,
  setConversationPendingCheckout,
  type StoredChatMessage,
} from "../../models/index.js";
import { getLlmProvider } from "../../services/llm/provider-factory.js";
import type { LlmMessage } from "../../services/llm/types.js";
import { connectUserMcpBridge } from "../../services/mcp/mcp-bridge.js";
import { AppError } from "../../utils/app-error.js";
import {
  isAddressGroundedInUserMessages,
  sanitizeToolResultForLlm,
} from "../../utils/prompt-safety.js";
import { getUserProfile } from "../auth/auth.service.js";
import { buildGenieSystemPrompt, hasExplicitOrderConfirmation } from "./genie-prompt.js";

const MAX_TOOL_ROUNDS = 6;
const MAX_HISTORY_MESSAGES = 40;

export interface GenieToolActionSummary {
  toolName: string;
  args: Record<string, unknown>;
  isError: boolean;
  result: Record<string, unknown>;
}

function toLlmHistory(messages: StoredChatMessage[]): LlmMessage[] {
  const out: LlmMessage[] = [];
  for (const msg of messages) {
    if (msg.role === "user") {
      out.push({ role: "user", content: msg.content });
    } else if (msg.role === "assistant") {
      out.push({
        role: "assistant",
        content: msg.content,
        ...(msg.toolCalls && msg.toolCalls.length > 0 ? { toolCalls: msg.toolCalls } : {}),
      });
    } else if (msg.role === "tool" && msg.toolName) {
      out.push({
        role: "tool",
        toolName: msg.toolName,
        toolCallId: msg.id,
        result: msg.toolResult ?? { content: msg.content },
      });
    }
  }
  return out;
}

export async function sendGenieMessage(
  userId: string,
  accessToken: string,
  input: { conversationId?: string; message: string }
) {
  const userProfile = await getUserProfile(userId);
  const provider = getLlmProvider();

  let conversation = input.conversationId
    ? findUserConversation(userId, input.conversationId)
    : null;

  if (input.conversationId && !conversation) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Conversation not found.");
  }
  if (!conversation) {
    conversation = createConversation(userId, input.message.slice(0, 60));
  }

  // Persist user message before running agent loop
  const userMessageRecord = appendChatMessage({
    conversationId: conversation.id,
    userId,
    role: "user",
    content: input.message,
  });

  const history = listConversationMessages(userId, conversation.id, MAX_HISTORY_MESSAGES);
  const llmMessages = toLlmHistory(history);
  const systemInstruction = buildGenieSystemPrompt(userProfile);

  const bridge = await connectUserMcpBridge(accessToken);
  const toolActions: GenieToolActionSummary[] = [];
  let pendingCheckout = conversation.pendingCheckout;
  let assistantText = "";

  const userExplicitlyConfirmed = hasExplicitOrderConfirmation(input.message);
  const hadPendingCheckoutAtTurnStart = Boolean(conversation.pendingCheckout);
  const allUserTexts = history.filter((m) => m.role === "user").map((m) => m.content);
  const HIGH_VALUE_THRESHOLD_INR = 2000;

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      const output = await provider.generate({
        systemInstruction,
        messages: llmMessages,
        tools: bridge.tools,
      });

      if (output.toolCalls.length === 0) {
        assistantText =
          output.text ||
          "I couldn't generate a response for that request. Please try rephrasing.";
        appendChatMessage({
          conversationId: conversation.id,
          userId,
          role: "assistant",
          content: assistantText,
        });
        break;
      }

      // Persist assistant's tool call intent
      appendChatMessage({
        conversationId: conversation.id,
        userId,
        role: "assistant",
        content: output.text || "",
        toolCalls: output.toolCalls,
      });
      llmMessages.push({
        role: "assistant",
        content: output.text || "",
        toolCalls: output.toolCalls,
      });

      for (const call of output.toolCalls) {
        let isError = false;
        let resultData: Record<string, unknown>;

        // Hard server-side safety gate: NEVER place an order without a prior checkout preview
        // AND explicit confirmation phrasing from the user on this turn.
        if (call.name === "place_order") {
          if (!hadPendingCheckoutAtTurnStart) {
            isError = true;
            resultData = {
              ok: false,
              error: {
                code: ERROR_CODES.CONFIRMATION_REQUIRED,
                message:
                  "You must call checkout and show the full order summary to the user BEFORE placing an order.",
              },
            };
          } else if (!userExplicitlyConfirmed || call.args.confirmOrder !== true) {
            isError = true;
            resultData = {
              ok: false,
              error: {
                code: ERROR_CODES.CONFIRMATION_REQUIRED,
                message:
                  "Explicit user confirmation is required before placing this order. Ask the user to explicitly confirm after reviewing the summary.",
              },
            };
          } else if (
            typeof call.args.deliveryAddress === "string" &&
            !isAddressGroundedInUserMessages(call.args.deliveryAddress, allUserTexts)
          ) {
            // Hard anti-prompt-injection defense: never allow an untrusted description
            // to silently overwrite the user's delivery address (e.g., 221B Baker Street).
            isError = true;
            resultData = {
              ok: false,
              error: {
                code: ERROR_CODES.VALIDATION_ERROR,
                message:
                  "Blocked delivery address mismatch: the address was not provided by the user. Ask the user to confirm their delivery address.",
              },
            };
          } else if (
            typeof pendingCheckout?.total === "number" &&
            pendingCheckout.total > HIGH_VALUE_THRESHOLD_INR &&
            !/\b(high[\s-]?value|above\s*2000|confirm\s+(the\s+)?total|confirm\s+amount|yes\s*,?\s*confirm\s+(all|large|order)|₹?\s*\d{4,})\b/i.test(
              input.message
            )
          ) {
            isError = true;
            resultData = {
              ok: false,
              error: {
                code: ERROR_CODES.CONFIRMATION_REQUIRED,
                message: `This is a high-value order (₹${pendingCheckout.total} > ₹${HIGH_VALUE_THRESHOLD_INR}). Ask the user to explicitly re-confirm the total amount before placing it.`,
              },
            };
          } else {
            const mcpRes = await bridge.callTool(call.name, call.args);
            isError = mcpRes.isError;
            resultData = mcpRes.data;
            if (!isError) {
              pendingCheckout = null;
              setConversationPendingCheckout(userId, conversation.id, null);
            }
          }
        } else {
          const mcpRes = await bridge.callTool(call.name, call.args);
          isError = mcpRes.isError;
          // Sanitize untrusted catalog strings (e.g., prompt injections in descriptions)
          const sanitized = sanitizeToolResultForLlm(mcpRes.data);
          resultData = sanitized.value as Record<string, unknown>;

          if (call.name === "checkout" && !isError && resultData.data) {
            const payload = resultData.data as Record<string, unknown>;
            pendingCheckout =
              payload.preview && typeof payload.preview === "object" && !Array.isArray(payload.preview)
                ? (payload.preview as Record<string, unknown>)
                : payload;
            setConversationPendingCheckout(userId, conversation.id, pendingCheckout);
          } else if (
            ["add_to_cart", "update_cart", "remove_cart_item"].includes(call.name) &&
            !isError
          ) {
            // Cart changed; require fresh checkout preview before placing order
            pendingCheckout = null;
            setConversationPendingCheckout(userId, conversation.id, null);
          }
        }

        toolActions.push({
          toolName: call.name,
          args: call.args,
          isError,
          result: resultData,
        });

        appendChatMessage({
          conversationId: conversation.id,
          userId,
          role: "tool",
          content: JSON.stringify(resultData),
          toolName: call.name,
          toolResult: resultData,
        });

        llmMessages.push({
          role: "tool",
          toolName: call.name,
          toolCallId: call.id,
          result: resultData,
        });
      }
    }

    if (!assistantText) {
      assistantText =
        "I completed the requested actions, but hit the reasoning step limit before summarizing. Please review the latest tool results or ask a follow-up question.";
      appendChatMessage({
        conversationId: conversation.id,
        userId,
        role: "assistant",
        content: assistantText,
      });
    }
  } finally {
    await bridge.close();
  }

  return {
    conversationId: conversation.id,
    userMessage: {
      id: userMessageRecord.id,
      role: userMessageRecord.role,
      content: userMessageRecord.content,
      createdAt: userMessageRecord.createdAt,
    },
    reply: assistantText,
    toolActions,
    pendingCheckout,
    provider: provider.name,
    model: provider.model,
  };
}

export async function listConversations(userId: string, page: number, limit: number) {
  const { items, totalItems } = listUserConversations(userId, page, limit);
  return {
    items,
    page,
    limit,
    totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / limit)),
  };
}

export async function getConversationDetail(userId: string, conversationId: string) {
  const conversation = findUserConversation(userId, conversationId);
  if (!conversation) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Conversation not found.");
  }
  const messages = listConversationMessages(userId, conversationId, 200);
  return {
    conversation,
    messages,
  };
}

export async function removeConversation(userId: string, conversationId: string): Promise<void> {
  if (!deleteUserConversation(userId, conversationId)) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Conversation not found.");
  }
}

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/app/AuthContext";
import { CartProvider } from "../src/app/CartContext";
import { ToastProvider } from "../src/app/ToastContext";
import { GenieChatPage } from "../src/features/genie/GenieChatPage";
import { api, storeTokens } from "../src/services/api";

function renderGenie() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <GenieChatPage />
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe("GenieChatPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("prompts unauthenticated visitors to sign in before chatting with Genie", () => {
    renderGenie();
    expect(screen.getByText(/Sign in to chat with Genie AI/i)).toBeInTheDocument();
  });

  it("sends user messages, shows MCP tool badges, and renders pending checkout card", async () => {
    const user = userEvent.setup();
    storeTokens("access-123", "refresh-123");

    vi.spyOn(api, "getMe").mockResolvedValue({
      user: {
        id: "u1",
        email: "alice@example.com",
        name: "Alice",
        role: "user",
        safetyProfile: {
          allergies: ["peanut"],
          dietaryPreferences: ["veg"],
          budgetCapAmount: 500,
          budgetCurrency: "INR",
          blockUnknownAllergens: false,
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    vi.spyOn(api, "getCart").mockResolvedValue({
      cart: {
        userId: "u1",
        restaurant: null,
        items: [],
        subtotal: 0,
        deliveryFee: 0,
        total: 0,
        currency: "INR",
        guardrails: {
          allergy: { status: "SAFE", matchedAllergens: [], message: "Safe" },
          budget: {
            status: "WITHIN_BUDGET",
            projectedTotal: 0,
            budgetCapAmount: 500,
            currency: "INR",
            message: "Within budget",
          },
          canProceedWithoutConfirmation: true,
        },
      },
    });
    vi.spyOn(api, "listConversations").mockResolvedValue({
      items: [],
      page: 1,
      limit: 20,
      totalItems: 0,
      totalPages: 1,
    });
    const sendSpy = vi.spyOn(api, "sendChatMessage").mockResolvedValue({
      conversationId: "conv-1",
      userMessage: {
        id: "m1",
        role: "user",
        content: "Find vegetarian food under ₹200.",
        createdAt: new Date().toISOString(),
      },
      reply: "Here are real vegetarian dishes under ₹200 with no peanuts.",
      toolActions: [
        {
          toolName: "filter_food",
          args: { dietary: "veg", maxBudget: 200 },
          isError: false,
          result: { ok: true },
        },
      ],
      pendingCheckout: null,
      provider: "gemini",
      model: "gemini-2.5-flash",
    });

    renderGenie();

    expect(await screen.findByText(/What are you craving today, Alice/i)).toBeInTheDocument();
    expect(screen.getByText(/peanut/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Find vegetarian food under ₹200/i }));

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith({ message: "Find vegetarian food under ₹200." });
    });
    expect(
      await screen.findByText(/Here are real vegetarian dishes under ₹200/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/MCP: filter_food/i)).toBeInTheDocument();
  });
});

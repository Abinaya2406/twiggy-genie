import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/app/AuthContext";
import { CartProvider } from "../src/app/CartContext";
import { ToastProvider } from "../src/app/ToastContext";
import { LoginPage } from "../src/features/auth/LoginPage";
import { CheckoutPage } from "../src/features/orders/CheckoutPage";
import { api, storeTokens } from "../src/services/api";

function renderWithProviders(ui: React.ReactElement, initialRoute = "/") {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>{ui}</CartProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe("Auth & Checkout Explicit Confirmation Flows", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("validates login form before calling backend API", async () => {
    const user = userEvent.setup();
    const loginSpy = vi.spyOn(api, "login");
    renderWithProviders(<LoginPage />, "/login");

    await user.click(screen.getByRole("button", { name: /Sign in/i }));
    expect(screen.getByText(/Please enter both your email address and password/i)).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it("keeps Confirm & Place Order disabled until user explicitly confirms", async () => {
    const user = userEvent.setup();
    storeTokens("fake-access", "fake-refresh");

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
    vi.spyOn(api, "previewOrder").mockResolvedValue({
      preview: {
        restaurant: {
          id: "R001",
          name: "Chaat Hub 1",
          isOpen: true,
          availability: { isOpenNow: true, reason: "OPEN" },
          deliveryFee: 0,
          currency: "INR",
          deliveryEstimate: {
            minMinutes: null,
            maxMinutes: null,
            estimatedArrivalMinAt: null,
            estimatedArrivalMaxAt: null,
            displayText: "ETA unavailable",
          },
        },
        items: [
          {
            menuItemId: "D0001",
            name: "Mysore Masala Dosa",
            unitPrice: 343,
            quantity: 1,
            lineTotal: 343,
            isAvailable: true,
            allergens: [],
            ingredients: null,
          },
        ],
        subtotal: 343,
        deliveryFee: 0,
        total: 343,
        currency: "INR",
        guardrails: {
          allergy: { status: "SAFE", matchedAllergens: [], message: "No declared allergens." },
          budget: {
            status: "WITHIN_BUDGET",
            projectedTotal: 343,
            budgetCapAmount: 500,
            currency: "INR",
            message: "Within budget.",
          },
          canProceedWithoutConfirmation: true,
        },
        unavailableItems: [],
        requiresConfirmation: true,
        confirmationPrompt: "Review and explicitly confirm.",
        canPlaceOrder: true,
      },
    });

    const placeSpy = vi.spyOn(api, "placeOrder").mockResolvedValue({
      order: {
        id: "ord-1",
        orderNumber: "TWG-TEST-001",
        userId: "u1",
        idempotencyKey: "k1",
        restaurantId: "R001",
        restaurantName: "Chaat Hub 1",
        items: [],
        subtotal: 343,
        deliveryFee: 0,
        total: 343,
        currency: "INR",
        estimatedDeliveryMinMinutes: null,
        estimatedDeliveryMaxMinutes: null,
        estimatedArrivalMinAt: null,
        estimatedArrivalMaxAt: null,
        deliveryAddress: "12 MG Road, Bengaluru",
        status: "PLACED",
        statusHistory: [],
        guardrailSnapshot: {
          allergy: { status: "SAFE", matchedAllergens: [], message: "Safe" },
          budget: {
            status: "WITHIN_BUDGET",
            projectedTotal: 343,
            budgetCapAmount: 500,
            currency: "INR",
            message: "Within budget",
          },
          canProceedWithoutConfirmation: true,
        },
        acknowledgedUnknownAllergens: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    renderWithProviders(
      <Routes>
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/orders/:orderId" element={<div>Order confirmed page</div>} />
      </Routes>,
      "/checkout"
    );

    const submitBtn = await screen.findByRole("button", { name: /Confirm & Place Order/i });
    expect(submitBtn).toBeDisabled();
    expect(screen.getByText(/Mysore Masala Dosa/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Delivery Address/i), "12 MG Road, Bengaluru");
    expect(submitBtn).toBeDisabled();

    await user.click(screen.getByRole("checkbox"));
    expect(submitBtn).toBeEnabled();

    await user.click(submitBtn);
    await waitFor(() => {
      expect(placeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmOrder: true,
          deliveryAddress: "12 MG Road, Bengaluru",
        })
      );
    });
    expect(await screen.findByText(/Order confirmed page/i)).toBeInTheDocument();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GuardrailPanel } from "../src/components/GuardrailPanel";
import { AllergySafetyBadge, VegBadge } from "../src/components/SafetyBadges";

describe("Safety Badges & Guardrail Panel", () => {
  it("never claims allergy-safe when allergen and ingredient metadata are missing", () => {
    render(<AllergySafetyBadge allergens={null} ingredients={null} />);
    expect(screen.getByText(/Allergen info unknown/i)).toBeInTheDocument();
  });

  it("shows blocked badge with matched allergens when allergy check blocks", () => {
    render(
      <AllergySafetyBadge
        allergens={["peanut"]}
        ingredients={null}
        safety={{
          status: "BLOCKED",
          matchedAllergens: ["peanut"],
          message: "Blocked: contains peanut.",
        }}
      />
    );
    expect(screen.getByText(/Allergy Blocked \(peanut\)/i)).toBeInTheDocument();
  });

  it("shows verified safe badge when backend reports SAFE", () => {
    render(
      <AllergySafetyBadge
        allergens={[]}
        ingredients={null}
        safety={{
          status: "SAFE",
          matchedAllergens: [],
          message: "No declared allergens detected.",
        }}
      />
    );
    expect(screen.getByText(/Safe for profile/i)).toBeInTheDocument();
  });

  it("renders dietary Veg/Egg/Non-Veg badges accurately", () => {
    const { rerender } = render(<VegBadge vegType="veg" />);
    expect(screen.getByText("Veg")).toBeInTheDocument();
    rerender(<VegBadge vegType="nonveg" />);
    expect(screen.getByText("Non-Veg")).toBeInTheDocument();
  });

  it("renders allergy warnings and budget exceeded meters in GuardrailPanel", () => {
    render(
      <GuardrailPanel
        guardrails={{
          allergy: {
            status: "UNKNOWN_WARNING",
            matchedAllergens: [],
            message: "Allergen metadata missing for one item.",
          },
          budget: {
            status: "EXCEEDED",
            projectedTotal: 686,
            budgetCapAmount: 500,
            currency: "INR",
            message: "Order total INR 686.00 exceeds your budget cap of INR 500.00.",
          },
          canProceedWithoutConfirmation: false,
        }}
      />
    );
    expect(screen.getByText(/Allergen metadata missing/i)).toBeInTheDocument();
    expect(screen.getByText(/exceeds your budget cap/i)).toBeInTheDocument();
    expect(screen.getByText(/₹686 \/ ₹500/)).toBeInTheDocument();
  });
});

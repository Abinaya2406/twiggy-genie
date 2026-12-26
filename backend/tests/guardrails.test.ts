import { describe, expect, it } from "vitest";
import {
  evaluateAllergyGuardrail,
  evaluateBudgetGuardrail,
  evaluateGuardrailSummary,
} from "../src/utils/guardrails.js";

describe("Allergy Guardrail", () => {
  it("returns SAFE when user has no declared allergies", () => {
    const result = evaluateAllergyGuardrail(
      [{ name: "Item A", allergens: null, ingredients: null }],
      { allergies: [], blockUnknownAllergens: true }
    );
    expect(result.status).toBe("SAFE");
  });

  it("blocks when an item matches a declared allergen (case-insensitive)", () => {
    const result = evaluateAllergyGuardrail(
      [{ name: "Item A", allergens: ["Peanuts", "Soy"], ingredients: null }],
      { allergies: ["peanut"], blockUnknownAllergens: false }
    );
    expect(result.status).toBe("BLOCKED");
    expect(result.matchedAllergens).toEqual(["peanut"]);
  });

  it("blocks when an ingredient matches a declared allergen", () => {
    const result = evaluateAllergyGuardrail(
      [{ name: "Item A", allergens: [], ingredients: ["Whole Milk", "Sugar"] }],
      { allergies: ["milk"], blockUnknownAllergens: false }
    );
    expect(result.status).toBe("BLOCKED");
    expect(result.matchedAllergens).toEqual(["milk"]);
  });

  it("returns UNKNOWN_WARNING when allergen and ingredient metadata are missing", () => {
    const result = evaluateAllergyGuardrail(
      [{ name: "Mystery Item", allergens: null, ingredients: null }],
      { allergies: ["gluten"], blockUnknownAllergens: false }
    );
    expect(result.status).toBe("UNKNOWN_WARNING");
    expect(result.message).toContain("Mystery Item");
  });

  it("returns SAFE when verified allergen metadata has no match", () => {
    const result = evaluateAllergyGuardrail(
      [{ name: "Verified Item", allergens: ["sesame"], ingredients: ["rice", "oil"] }],
      { allergies: ["peanuts"], blockUnknownAllergens: true }
    );
    expect(result.status).toBe("SAFE");
  });
});

describe("Budget Guardrail", () => {
  it("returns NO_LIMIT_SET when cap is null", () => {
    const result = evaluateBudgetGuardrail(500, {
      budgetCapAmount: null,
      budgetCurrency: "INR",
    });
    expect(result.status).toBe("NO_LIMIT_SET");
  });

  it("returns WITHIN_BUDGET below approaching threshold", () => {
    const result = evaluateBudgetGuardrail(200, {
      budgetCapAmount: 500,
      budgetCurrency: "INR",
    });
    expect(result.status).toBe("WITHIN_BUDGET");
  });

  it("returns APPROACHING_LIMIT at or above 85% of cap", () => {
    const result = evaluateBudgetGuardrail(450, {
      budgetCapAmount: 500,
      budgetCurrency: "INR",
    });
    expect(result.status).toBe("APPROACHING_LIMIT");
  });

  it("returns EXCEEDED when projected total is above cap", () => {
    const result = evaluateBudgetGuardrail(501, {
      budgetCapAmount: 500,
      budgetCurrency: "INR",
    });
    expect(result.status).toBe("EXCEEDED");
  });
});

describe("Guardrail Summary", () => {
  it("marks canProceedWithoutConfirmation false on unknown allergen warning", () => {
    const summary = evaluateGuardrailSummary(
      [{ name: "Item X", allergens: null, ingredients: null }],
      100,
      {
        allergies: ["nuts"],
        dietaryPreferences: [],
        budgetCapAmount: 500,
        budgetCurrency: "INR",
        blockUnknownAllergens: false,
      }
    );
    expect(summary.allergy.status).toBe("UNKNOWN_WARNING");
    expect(summary.budget.status).toBe("WITHIN_BUDGET");
    expect(summary.canProceedWithoutConfirmation).toBe(false);
  });
});


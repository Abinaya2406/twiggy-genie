import type {
  AllergyGuardrailEvaluation,
  BudgetGuardrailEvaluation,
  GuardrailSummary,
  UserSafetyProfile,
} from "@twiggy-genie/shared";

const DEFAULT_APPROACHING_THRESHOLD = 0.85;

function normalizeTerm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export interface ItemAllergenInput {
  name: string;
  /**
   * `null` or `undefined` means allergen metadata is missing from the dataset.
   * It MUST NEVER be silently treated as allergen-free.
   */
  allergens?: string[] | null;
  ingredients?: string[] | null;
}

/**
 * Deterministically evaluates one or more food items against a user's declared allergies.
 */
export function evaluateAllergyGuardrail(
  items: ItemAllergenInput[],
  safetyProfile: Pick<UserSafetyProfile, "allergies" | "blockUnknownAllergens">
): AllergyGuardrailEvaluation {
  const userAllergies = Array.from(
    new Set(safetyProfile.allergies.map(normalizeTerm).filter(Boolean))
  );

  if (userAllergies.length === 0 || items.length === 0) {
    return {
      status: "SAFE",
      matchedAllergens: [],
      message:
        userAllergies.length === 0
          ? "No allergies configured on your profile."
          : "No items to evaluate.",
    };
  }

  const matchedAllergens = new Set<string>();
  const unknownItems: string[] = [];

  for (const item of items) {
    const hasAllergenMeta = Array.isArray(item.allergens);
    const hasIngredientMeta = Array.isArray(item.ingredients);

    if (!hasAllergenMeta && !hasIngredientMeta) {
      unknownItems.push(item.name);
      continue;
    }

    const declaredTokens = [
      ...(item.allergens ?? []),
      ...(item.ingredients ?? []),
    ].map(normalizeTerm);

    for (const allergen of userAllergies) {
      const hit = declaredTokens.some(
        (token) => token === allergen || token.includes(allergen)
      );
      if (hit) {
        matchedAllergens.add(allergen);
      }
    }

    // If allergens array itself is null/missing while ingredients are empty, stay conservative
    if (!hasAllergenMeta && (item.ingredients?.length ?? 0) === 0) {
      unknownItems.push(item.name);
    }
  }

  if (matchedAllergens.size > 0) {
    const list = Array.from(matchedAllergens).sort();
    return {
      status: "BLOCKED",
      matchedAllergens: list,
      message: `Blocked: contains declared allergen(s): ${list.join(", ")}.`,
    };
  }

  if (unknownItems.length > 0) {
    return {
      status: "UNKNOWN_WARNING",
      matchedAllergens: [],
      message: safetyProfile.blockUnknownAllergens
        ? `Allergen metadata missing for: ${unknownItems.join(", ")}. Blocked by your strict unknown-allergen safety setting.`
        : `Allergen metadata missing for: ${unknownItems.join(", ")}. Verify ingredients before ordering.`,
    };
  }

  return {
    status: "SAFE",
    matchedAllergens: [],
    message: "No declared allergens detected in item metadata.",
  };
}

/**
 * Deterministically evaluates projected total against the user's configured budget cap.
 */
export function evaluateBudgetGuardrail(
  projectedTotal: number | null,
  safetyProfile: Pick<UserSafetyProfile, "budgetCapAmount" | "budgetCurrency">,
  approachingThreshold: number = DEFAULT_APPROACHING_THRESHOLD
): BudgetGuardrailEvaluation {
  const cap = safetyProfile.budgetCapAmount;
  const currency = safetyProfile.budgetCurrency;

  if (cap === null || cap === undefined) {
    return {
      status: "NO_LIMIT_SET",
      projectedTotal,
      budgetCapAmount: null,
      currency,
      message: "No per-order budget limit is set.",
    };
  }

  if (projectedTotal === null || Number.isNaN(projectedTotal)) {
    return {
      status: "WITHIN_BUDGET",
      projectedTotal: null,
      budgetCapAmount: cap,
      currency,
      message: "Order total could not be evaluated yet.",
    };
  }

  const label = currency ? `${currency} ` : "";
  if (projectedTotal > cap) {
    return {
      status: "EXCEEDED",
      projectedTotal,
      budgetCapAmount: cap,
      currency,
      message: `Order total ${label}${projectedTotal.toFixed(2)} exceeds your budget cap of ${label}${cap.toFixed(2)}.`,
    };
  }

  if (projectedTotal >= cap * approachingThreshold) {
    return {
      status: "APPROACHING_LIMIT",
      projectedTotal,
      budgetCapAmount: cap,
      currency,
      message: `Order total ${label}${projectedTotal.toFixed(2)} is approaching your budget cap of ${label}${cap.toFixed(2)}.`,
    };
  }

  return {
    status: "WITHIN_BUDGET",
    projectedTotal,
    budgetCapAmount: cap,
    currency,
    message: `Within budget (${label}${projectedTotal.toFixed(2)} / ${label}${cap.toFixed(2)}).`,
  };
}

export function evaluateGuardrailSummary(
  items: ItemAllergenInput[],
  projectedTotal: number | null,
  safetyProfile: UserSafetyProfile
): GuardrailSummary {
  const allergy = evaluateAllergyGuardrail(items, safetyProfile);
  const budget = evaluateBudgetGuardrail(projectedTotal, safetyProfile);

  const allergyBlocked =
    allergy.status === "BLOCKED" ||
    (allergy.status === "UNKNOWN_WARNING" && safetyProfile.blockUnknownAllergens);
  const budgetBlocked = budget.status === "EXCEEDED";

  return {
    allergy,
    budget,
    canProceedWithoutConfirmation: !allergyBlocked && !budgetBlocked && allergy.status === "SAFE",
  };
}


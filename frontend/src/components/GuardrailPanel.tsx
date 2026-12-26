import { AlertTriangle, CheckCircle2, ShieldAlert, ShieldQuestion, Wallet } from "lucide-react";
import { formatCurrency } from "../services/format";
import type { GuardrailSummary } from "../services/types";

export function GuardrailPanel({ guardrails }: { guardrails: GuardrailSummary }) {
  const { allergy, budget } = guardrails;

  const allergyStyle =
    allergy.status === "BLOCKED"
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : allergy.status === "UNKNOWN_WARNING"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-emerald-200 bg-emerald-50 text-emerald-800";

  const AllergyIcon =
    allergy.status === "BLOCKED"
      ? ShieldAlert
      : allergy.status === "UNKNOWN_WARNING"
        ? ShieldQuestion
        : CheckCircle2;

  const budgetStyle =
    budget.status === "EXCEEDED"
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : budget.status === "APPROACHING_LIMIT"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-zinc-200 bg-zinc-50 text-zinc-800";

  const BudgetIcon = budget.status === "EXCEEDED" ? AlertTriangle : Wallet;

  const progressPct =
    budget.budgetCapAmount && budget.budgetCapAmount > 0 && budget.projectedTotal !== null
      ? Math.min(100, Math.round((budget.projectedTotal / budget.budgetCapAmount) * 100))
      : null;

  return (
    <div className="space-y-2.5">
      <div className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${allergyStyle}`}>
        <AllergyIcon className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-semibold">Allergy Safety Check</p>
          <p className="mt-0.5 leading-relaxed opacity-90">{allergy.message}</p>
        </div>
      </div>

      <div className={`rounded-xl border p-3 text-xs ${budgetStyle}`}>
        <div className="flex items-start gap-2.5">
          <BudgetIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">Budget Guardrail</p>
              {budget.budgetCapAmount !== null && budget.projectedTotal !== null && (
                <span className="font-mono text-[11px] font-semibold">
                  {formatCurrency(budget.projectedTotal, budget.currency)} /{" "}
                  {formatCurrency(budget.budgetCapAmount, budget.currency)}
                </span>
              )}
            </div>
            <p className="mt-0.5 leading-relaxed opacity-90">{budget.message}</p>
          </div>
        </div>
        {progressPct !== null && (
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-black/10">
            <div
              className={`h-full rounded-full transition-all ${
                budget.status === "EXCEEDED"
                  ? "bg-rose-600"
                  : budget.status === "APPROACHING_LIMIT"
                    ? "bg-amber-500"
                    : "bg-emerald-600"
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

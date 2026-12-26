import { useState, type FormEvent } from "react";
import { ShieldCheck, UserPlus } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../app/AuthContext";
import { useToast } from "../../app/ToastContext";
import { ErrorBanner } from "../../components/StatusStates";

const COMMON_ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"];
const DIETARY_OPTIONS = ["veg", "egg", "nonveg", "jain"];

export function RegisterPage() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [allergies, setAllergies] = useState<string[]>([]);
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>([]);
  const [budgetCap, setBudgetCap] = useState("");
  const [blockUnknownAllergens, setBlockUnknownAllergens] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.trim().length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    const parsedBudget = budgetCap.trim() ? Number(budgetCap) : null;
    if (parsedBudget !== null && (Number.isNaN(parsedBudget) || parsedBudget < 0)) {
      setError("Budget cap must be a valid non-negative number.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        safetyProfile: {
          allergies,
          dietaryPreferences,
          budgetCapAmount: parsedBudget,
          budgetCurrency: parsedBudget !== null ? "INR" : null,
          blockUnknownAllergens,
        },
      });
      showToast("success", `Welcome to Twiggy Genie, ${user.name}!`);
      navigate("/restaurants", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your account.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl py-4">
      <div className="card p-6 sm:p-8">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold text-zinc-900">Create your account</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Configure your optional allergy, diet, and budget guardrails right away.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          {error && <ErrorBanner message={error} />}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-name" className="mb-1.5 block text-sm font-semibold text-zinc-800">
                Full name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Abinaya S"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="mb-1.5 block text-sm font-semibold text-zinc-800">
                Email address
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className="mb-1.5 block text-sm font-semibold text-zinc-800">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="input-field"
            />
          </div>

          <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Safety & Dining Profile (Optional)
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-zinc-700">Declared allergies</p>
              <div className="flex flex-wrap gap-2">
                {COMMON_ALLERGENS.map((allergen) => {
                  const active = allergies.includes(allergen);
                  return (
                    <button
                      key={allergen}
                      type="button"
                      onClick={() => toggleItem(allergies, allergen, setAllergies)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? "border-rose-300 bg-rose-600 text-white"
                          : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300"
                      }`}
                    >
                      {allergen.replace("_", " ")}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-zinc-700">Dietary preferences</p>
              <div className="flex flex-wrap gap-2">
                {DIETARY_OPTIONS.map((tag) => {
                  const active = dietaryPreferences.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        toggleItem(dietaryPreferences, tag, setDietaryPreferences)
                      }
                      className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition ${
                        active
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="reg-budget"
                  className="mb-1 block text-xs font-semibold text-zinc-700"
                >
                  Per-order budget cap (₹ INR)
                </label>
                <input
                  id="reg-budget"
                  type="number"
                  min={0}
                  value={budgetCap}
                  onChange={(e) => setBudgetCap(e.target.value)}
                  placeholder="e.g., 500"
                  className="input-field"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 self-end rounded-xl border border-zinc-200 bg-white p-2.5 text-xs font-medium text-zinc-700">
                <input
                  type="checkbox"
                  checked={blockUnknownAllergens}
                  onChange={(e) => setBlockUnknownAllergens(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 text-brand-600 focus:ring-brand-500"
                />
                Block items with unknown allergens
              </label>
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
            <UserPlus className="h-4 w-4" />
            {submitting ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-zinc-600">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

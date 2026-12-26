import { useState, type FormEvent } from "react";
import { KeyRound, Save, ShieldCheck, User } from "lucide-react";
import { useAuth } from "../../app/AuthContext";
import { useToast } from "../../app/ToastContext";
import { ErrorBanner } from "../../components/StatusStates";
import { api, storeTokens } from "../../services/api";

const COMMON_ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"];
const DIETARY_OPTIONS = ["veg", "egg", "nonveg", "jain"];

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [allergies, setAllergies] = useState<string[]>(user?.safetyProfile.allergies ?? []);
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>(
    user?.safetyProfile.dietaryPreferences ?? []
  );
  const [budgetCap, setBudgetCap] = useState(
    user?.safetyProfile.budgetCapAmount !== null &&
      user?.safetyProfile.budgetCapAmount !== undefined
      ? String(user.safetyProfile.budgetCapAmount)
      : ""
  );
  const [blockUnknownAllergens, setBlockUnknownAllergens] = useState(
    Boolean(user?.safetyProfile.blockUnknownAllergens)
  );
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPw, setChangingPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  if (!user) return null;

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const parsedBudget = budgetCap.trim() ? Number(budgetCap) : null;
    if (parsedBudget !== null && (Number.isNaN(parsedBudget) || parsedBudget < 0)) {
      setProfileError("Budget cap must be a valid non-negative number.");
      return;
    }

    setSaving(true);
    try {
      const { user: updated } = await api.updateProfile({
        name: name.trim(),
        email: email.trim(),
        allergies,
        dietaryPreferences,
        budgetCapAmount: parsedBudget,
        budgetCurrency: parsedBudget !== null ? "INR" : null,
        blockUnknownAllergens,
      });
      setUser(updated);
      showToast("success", "Profile & safety guardrails saved.");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (newPassword.trim().length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }

    setChangingPw(true);
    try {
      const res = await api.changePassword({ currentPassword, newPassword });
      storeTokens(res.accessToken, res.refreshToken);
      setUser(res.user);
      setCurrentPassword("");
      setNewPassword("");
      showToast("success", "Password updated and old sessions revoked.");
    } catch (err) {
      setPwError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-zinc-900 sm:text-3xl">
          Profile & Safety Guardrails
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Your preferences are enforced deterministically on the backend, cart, checkout, and MCP
          tools.
        </p>
      </div>

      <form onSubmit={handleSaveProfile} className="card space-y-5 p-6">
        <div className="flex items-center gap-2 text-base font-bold text-zinc-900">
          <User className="h-4 w-4 text-brand-600" />
          Account Details
        </div>
        {profileError && <ErrorBanner message={profileError} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="prof-name" className="mb-1.5 block text-sm font-semibold text-zinc-800">
              Full name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label htmlFor="prof-email" className="mb-1.5 block text-sm font-semibold text-zinc-800">
              Email address
            </label>
            <input
              id="prof-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
            />
          </div>
        </div>

        <div className="space-y-4 border-t border-zinc-100 pt-4">
          <div className="flex items-center gap-2 text-base font-bold text-zinc-900">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Allergy, Dietary & Budget Rules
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
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-rose-600 bg-rose-600 text-white"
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
                    onClick={() => toggleItem(dietaryPreferences, tag, setDietaryPreferences)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize transition ${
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
                htmlFor="prof-budget"
                className="mb-1.5 block text-xs font-semibold text-zinc-700"
              >
                Per-order budget cap (₹ INR)
              </label>
              <input
                id="prof-budget"
                type="number"
                min={0}
                value={budgetCap}
                onChange={(e) => setBudgetCap(e.target.value)}
                placeholder="No limit set"
                className="input-field"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 self-end rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs font-medium text-zinc-700">
              <input
                type="checkbox"
                checked={blockUnknownAllergens}
                onChange={(e) => setBlockUnknownAllergens(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 text-brand-600"
              />
              Strictly block dishes with unknown allergen data
            </label>
          </div>
        </div>

        <button type="submit" disabled={saving} className="btn-primary">
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </form>

      <form onSubmit={handleChangePassword} className="card space-y-4 p-6">
        <div className="flex items-center gap-2 text-base font-bold text-zinc-900">
          <KeyRound className="h-4 w-4 text-zinc-600" />
          Change Password
        </div>
        {pwError && <ErrorBanner message={pwError} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pw-current" className="mb-1.5 block text-xs font-semibold text-zinc-700">
              Current password
            </label>
            <input
              id="pw-current"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label htmlFor="pw-new" className="mb-1.5 block text-xs font-semibold text-zinc-700">
              New password
            </label>
            <input
              id="pw-new"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input-field"
            />
          </div>
        </div>

        <button type="submit" disabled={changingPw} className="btn-secondary">
          {changingPw ? "Updating..." : "Update Password"}
        </button>
      </form>
    </div>
  );
}

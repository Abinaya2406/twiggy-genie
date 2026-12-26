import { useState } from "react";
import {
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../app/AuthContext";
import { useCart } from "../app/CartContext";
import { useToast } from "../app/ToastContext";
import { MCP_PUBLIC_URL } from "../services/api";

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, logout } = useAuth();
  const { itemCount } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    showToast("info", "You have been signed out.");
    navigate("/");
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold transition ${
      isActive
        ? "bg-brand-50 text-brand-700"
        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-ivory">
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-zinc-900"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </span>
            <span>
              Twiggy <span className="text-brand-600">Genie</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            <NavLink to="/restaurants" className={navClass}>
              <UtensilsCrossed className="h-4 w-4" />
              Restaurants
            </NavLink>
            <NavLink to="/genie" className={navClass}>
              <Sparkles className="h-4 w-4" />
              Genie AI
            </NavLink>
            {isAuthenticated && (
              <>
                <NavLink to="/orders" className={navClass}>
                  <Package className="h-4 w-4" />
                  Orders
                </NavLink>
                <NavLink to="/profile" className={navClass}>
                  <User className="h-4 w-4" />
                  Profile
                </NavLink>
              </>
            )}
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            <Link
              to="/cart"
              className="relative inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-semibold text-zinc-800 transition hover:border-brand-300 hover:bg-brand-50"
              aria-label="Shopping cart"
            >
              <ShoppingBag className="h-4 w-4 text-brand-600" />
              Cart
              {itemCount > 0 && (
                <span className="ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-bold text-white">
                  {itemCount}
                </span>
              )}
            </Link>

            {isAuthenticated ? (
              <div className="flex items-center gap-2">
                <span className="hidden text-xs font-medium text-zinc-500 lg:inline">
                  {user?.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn-secondary px-3 py-2 text-xs"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/login" className="btn-secondary px-3.5 py-2">
                  Sign in
                </Link>
                <Link to="/register" className="btn-primary px-3.5 py-2">
                  Create account
                </Link>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <Link
              to="/cart"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-800"
              aria-label="Shopping cart"
            >
              <ShoppingBag className="h-5 w-5 text-brand-600" />
              {itemCount > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                  {itemCount}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-800"
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-zinc-200 bg-white px-4 py-3 md:hidden">
            <div className="flex flex-col gap-1">
              <NavLink
                to="/restaurants"
                className={navClass}
                onClick={() => setMobileOpen(false)}
              >
                <UtensilsCrossed className="h-4 w-4" />
                Restaurants
              </NavLink>
              <NavLink to="/genie" className={navClass} onClick={() => setMobileOpen(false)}>
                <Sparkles className="h-4 w-4" />
                Genie AI
              </NavLink>
              {isAuthenticated ? (
                <>
                  <NavLink to="/orders" className={navClass} onClick={() => setMobileOpen(false)}>
                    <Package className="h-4 w-4" />
                    Orders
                  </NavLink>
                  <NavLink to="/profile" className={navClass} onClick={() => setMobileOpen(false)}>
                    <User className="h-4 w-4" />
                    Profile
                  </NavLink>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-2 inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-200 px-3 py-2.5 text-sm font-semibold text-zinc-800"
                  >
                    <LogOut className="h-4 w-4" />
                    Logout ({user?.name})
                  </button>
                </>
              ) : (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Link
                    to="/login"
                    className="btn-secondary"
                    onClick={() => setMobileOpen(false)}
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    className="btn-primary"
                    onClick={() => setMobileOpen(false)}
                  >
                    Register
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {children}
      </main>

      <footer className="border-t border-zinc-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-6 text-xs text-zinc-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              <strong className="font-semibold text-zinc-700">Twiggy Genie</strong> · India AI Open
              Round 2 · Deterministic allergy & budget guardrails · Official dataset on SQLite
            </span>
          </div>
          <div className="font-mono text-[11px] text-zinc-400">
            MCP Streamable HTTP: {MCP_PUBLIC_URL}
          </div>
        </div>
      </footer>
    </div>
  );
}

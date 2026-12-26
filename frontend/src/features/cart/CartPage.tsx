import { useState } from "react";
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/AuthContext";
import { useCart } from "../../app/CartContext";
import { useToast } from "../../app/ToastContext";
import { GuardrailPanel } from "../../components/GuardrailPanel";
import { EmptyState, LoadingSpinner } from "../../components/StatusStates";
import { formatCurrency } from "../../services/format";

export function CartPage() {
  const { isAuthenticated } = useAuth();
  const { cart, isLoading, updateItem, removeItem, clearCart } = useCart();
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!isAuthenticated) {
    return (
      <EmptyState
        title="Sign in to view your cart"
        description="Every user's shopping cart is private and protected with JWT authentication."
        action={
          <div className="flex gap-2">
            <Link to="/login" className="btn-primary">
              Sign in
            </Link>
            <Link to="/register" className="btn-secondary">
              Create account
            </Link>
          </div>
        }
      />
    );
  }

  if (isLoading && !cart) {
    return <LoadingSpinner label="Loading your cart..." />;
  }

  if (!cart || !cart.restaurant || cart.items.length === 0) {
    return (
      <EmptyState
        title="Your cart is empty"
        description="Browse real restaurants from the official competition dataset or ask Genie AI to suggest something delicious."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link to="/restaurants" className="btn-primary">
              Browse restaurants
            </Link>
            <Link to="/genie" className="btn-secondary">
              Ask Genie AI
            </Link>
          </div>
        }
      />
    );
  }

  const handleQty = async (menuItemId: string, nextQty: number) => {
    setBusyId(menuItemId);
    try {
      await updateItem(menuItemId, nextQty);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not update item.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (menuItemId: string) => {
    setBusyId(menuItemId);
    try {
      await removeItem(menuItemId);
      showToast("info", "Item removed from cart.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not remove item.");
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async () => {
    if (!window.confirm("Remove all items from your cart?")) return;
    setBusyId("__all__");
    try {
      await clearCart();
      showToast("info", "Cart cleared.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not clear cart.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-zinc-900 sm:text-3xl">Your Cart</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Ordering from{" "}
            <Link
              to={`/restaurants/${cart.restaurant.id}`}
              className="font-semibold text-brand-600 hover:underline"
            >
              {cart.restaurant.name}
            </Link>{" "}
            ({cart.restaurant.id})
          </p>
        </div>
        <button
          type="button"
          disabled={busyId === "__all__"}
          onClick={handleClear}
          className="btn-danger px-3 py-2 text-xs"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear cart
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {cart.items.map((item) => (
            <div key={item.menuItemId} className="card flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-base font-bold text-zinc-900">{item.name}</h2>
                  <span className="font-mono text-[11px] text-zinc-400">{item.menuItemId}</span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {formatCurrency(item.unitPrice, cart.currency)} each
                  {item.allergens === null
                    ? " · Allergen info unknown"
                    : item.allergens.length > 0
                      ? ` · Allergens: ${item.allergens.join(", ")}`
                      : " · No listed allergens"}
                </p>
                {item.notes && (
                  <p className="mt-1 text-xs italic text-zinc-500">Note: {item.notes}</p>
                )}
              </div>

              <div className="flex items-center gap-4">
                <div className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-2 py-1">
                  <button
                    type="button"
                    disabled={busyId === item.menuItemId}
                    onClick={() => handleQty(item.menuItemId, item.quantity - 1)}
                    className="rounded-lg p-1 text-zinc-700 hover:bg-zinc-200"
                    aria-label={`Decrease quantity of ${item.name}`}
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[20px] text-center text-sm font-bold">{item.quantity}</span>
                  <button
                    type="button"
                    disabled={busyId === item.menuItemId}
                    onClick={() => handleQty(item.menuItemId, item.quantity + 1)}
                    className="rounded-lg p-1 text-zinc-700 hover:bg-zinc-200"
                    aria-label={`Increase quantity of ${item.name}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <span className="min-w-[68px] text-right text-sm font-extrabold text-zinc-900">
                  {formatCurrency(item.lineTotal, cart.currency)}
                </span>

                <button
                  type="button"
                  disabled={busyId === item.menuItemId}
                  onClick={() => handleRemove(item.menuItemId)}
                  className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600"
                  aria-label={`Remove ${item.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <aside className="space-y-4">
          <div className="card space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
              <ShoppingBag className="h-4 w-4 text-brand-600" />
              Bill Summary
            </h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between text-zinc-600">
                <dt>Subtotal</dt>
                <dd className="font-semibold text-zinc-900">
                  {formatCurrency(cart.subtotal, cart.currency)}
                </dd>
              </div>
              <div className="flex justify-between text-zinc-600">
                <dt>Delivery fee</dt>
                <dd className="font-semibold text-zinc-900">
                  {formatCurrency(cart.deliveryFee, cart.currency)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-zinc-200 pt-2.5 text-base font-extrabold text-zinc-900">
                <dt>Total</dt>
                <dd>{formatCurrency(cart.total, cart.currency)}</dd>
              </div>
            </dl>

            <GuardrailPanel guardrails={cart.guardrails} />

            <Link to="/checkout" className="btn-primary w-full py-3">
              Proceed to Checkout
              <ArrowRight className="h-4 w-4" />
            </Link>
            <p className="text-center text-[11px] text-zinc-500">
              You will review and explicitly confirm your order on the next page.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

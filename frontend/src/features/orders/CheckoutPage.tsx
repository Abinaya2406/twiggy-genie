import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, MapPin, ShieldCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useCart } from "../../app/CartContext";
import { useToast } from "../../app/ToastContext";
import { GuardrailPanel } from "../../components/GuardrailPanel";
import { EmptyState, ErrorBanner, LoadingSpinner } from "../../components/StatusStates";
import { api } from "../../services/api";
import { formatCurrency, generateIdempotencyKey } from "../../services/format";
import type { OrderPreview } from "../../services/types";

export function CheckoutPage() {
  const { refreshCart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [explicitConfirm, setExplicitConfirm] = useState(false);
  const [ackUnknownAllergens, setAckUnknownAllergens] = useState(false);
  const [idempotencyKey] = useState(() => generateIdempotencyKey("web-order"));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadPreview = async () => {
    setLoading(true);
    setError(null);
    try {
      const { preview: next } = await api.previewOrder();
      setPreview(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load checkout preview.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPreview();
  }, []);

  if (loading) {
    return <LoadingSpinner label="Verifying live prices, availability, and safety guardrails..." />;
  }

  if (error || !preview) {
    return (
      <EmptyState
        title="Checkout unavailable"
        description={error || "Your cart is empty. Add items before checking out."}
        action={
          <div className="flex gap-2">
            <Link to="/cart" className="btn-secondary">
              Back to cart
            </Link>
            <Link to="/restaurants" className="btn-primary">
              Browse restaurants
            </Link>
          </div>
        }
      />
    );
  }

  const needsUnknownAck = preview.guardrails.allergy.status === "UNKNOWN_WARNING";
  const blockedByGuardrail = !preview.canPlaceOrder;

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (deliveryAddress.trim().length < 5) {
      setSubmitError("Please enter a complete delivery address (at least 5 characters).");
      return;
    }
    if (!explicitConfirm) {
      setSubmitError("Please check the explicit confirmation box before placing your order.");
      return;
    }
    if (needsUnknownAck && !ackUnknownAllergens) {
      setSubmitError("Please acknowledge the unknown-allergen warning before proceeding.");
      return;
    }

    setSubmitting(true);
    try {
      const { order } = await api.placeOrder({
        idempotencyKey,
        deliveryAddress: deliveryAddress.trim(),
        confirmOrder: true,
        acknowledgeUnknownAllergens: needsUnknownAck ? ackUnknownAllergens : false,
      });
      await refreshCart();
      showToast("success", `Order ${order.orderNumber} placed!`);
      navigate(`/orders/${order.id}`, { state: { justPlaced: true }, replace: true });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not place your order.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        to="/cart"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-600 hover:text-brand-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to cart
      </Link>

      <div>
        <h1 className="text-2xl font-extrabold text-zinc-900 sm:text-3xl">
          Review & Confirm Order
        </h1>
        <p className="mt-1 text-sm text-zinc-600">{preview.confirmationPrompt}</p>
      </div>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="card space-y-3 p-5">
            <h2 className="text-base font-bold text-zinc-900">
              {preview.restaurant.name}{" "}
              <span className="font-mono text-xs font-normal text-zinc-400">
                ({preview.restaurant.id})
              </span>
            </h2>
            <ul className="divide-y divide-zinc-100 text-sm">
              {preview.items.map((item) => (
                <li key={item.menuItemId} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold text-zinc-900">
                      {item.quantity} × {item.name}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {formatCurrency(item.unitPrice, preview.currency)} each
                      {item.notes ? ` · ${item.notes}` : ""}
                    </p>
                  </div>
                  <span className="font-bold text-zinc-900">
                    {formatCurrency(item.lineTotal, preview.currency)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card space-y-3 p-5">
            <label
              htmlFor="delivery-address"
              className="flex items-center gap-2 text-sm font-bold text-zinc-900"
            >
              <MapPin className="h-4 w-4 text-brand-600" />
              Delivery Address
            </label>
            <textarea
              id="delivery-address"
              rows={3}
              required
              minLength={5}
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="House/Flat no., street, landmark, city, pincode"
              className="input-field resize-none"
            />
          </div>

          <div className="card space-y-3 p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Safety & Explicit Confirmation
            </div>

            <GuardrailPanel guardrails={preview.guardrails} />

            {preview.total > 2000 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                <strong>High-value order notice:</strong> Your total exceeds ₹2,000. Please double-check
                all quantities and items before confirming.
              </div>
            )}

            {needsUnknownAck && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                <input
                  type="checkbox"
                  checked={ackUnknownAllergens}
                  onChange={(e) => setAckUnknownAllergens(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600"
                />
                <span>
                  I understand that allergen or ingredient information is missing for one or more
                  items and I accept responsibility for verifying before consuming.
                </span>
              </label>
            )}

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50/70 p-3 text-sm font-semibold text-zinc-900">
              <input
                type="checkbox"
                checked={explicitConfirm}
                onChange={(e) => setExplicitConfirm(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-brand-400 text-brand-600"
              />
              <span>
                I have reviewed the items, live prices, safety checks, and total of{" "}
                {formatCurrency(preview.total, preview.currency)}, and I explicitly confirm placing
                this order.
              </span>
            </label>

            {submitError && <ErrorBanner message={submitError} />}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="card space-y-4 p-5">
            <h2 className="text-base font-bold text-zinc-900">Order Total</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between text-zinc-600">
                <dt>Subtotal</dt>
                <dd className="font-semibold text-zinc-900">
                  {formatCurrency(preview.subtotal, preview.currency)}
                </dd>
              </div>
              <div className="flex justify-between text-zinc-600">
                <dt>Delivery fee</dt>
                <dd className="font-semibold text-zinc-900">
                  {formatCurrency(preview.deliveryFee, preview.currency)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-zinc-200 pt-2.5 text-base font-extrabold text-zinc-900">
                <dt>Payable Total</dt>
                <dd>{formatCurrency(preview.total, preview.currency)}</dd>
              </div>
            </dl>

            <button
              type="submit"
              disabled={submitting || blockedByGuardrail || !explicitConfirm}
              className="btn-primary w-full py-3"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Placing order..." : "Confirm & Place Order"}
            </button>

            {blockedByGuardrail && (
              <p className="text-xs font-medium text-rose-700">
                This order is blocked by safety guardrails or restaurant/item availability. Return
                to your cart to adjust items.
              </p>
            )}
          </div>
        </aside>
      </form>
    </div>
  );
}

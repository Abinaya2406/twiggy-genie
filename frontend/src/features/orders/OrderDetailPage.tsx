import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useToast } from "../../app/ToastContext";
import { GuardrailPanel } from "../../components/GuardrailPanel";
import { ErrorBanner, LoadingSpinner } from "../../components/StatusStates";
import { api } from "../../services/api";
import { formatCurrency, formatDateTime, formatOrderStatus } from "../../services/format";
import type { OrderRecord, OrderTracking } from "../../services/types";

const LIFECYCLE_STEPS = [
  "PLACED",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export function OrderDetailPage() {
  const { orderId = "" } = useParams();
  const location = useLocation();
  const { showToast } = useToast();
  const justPlaced = Boolean((location.state as { justPlaced?: boolean } | null)?.justPlaced);

  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);
  const [draftAddress, setDraftAddress] = useState("");
  const [savingAddress, setSavingAddress] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrder = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [orderRes, trackRes] = await Promise.all([
        api.getOrder(orderId),
        api.getOrderTracking(orderId),
      ]);
      setOrder(orderRes.order);
      setTracking(trackRes.tracking);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load order details.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (orderId) void loadOrder();
  }, [orderId]);

  const handleCancel = async () => {
    if (!window.confirm("Are you sure you want to cancel this order?")) return;
    setCancelling(true);
    try {
      const { order: updated } = await api.cancelOrder(orderId);
      setOrder(updated);
      const { tracking: updatedTrack } = await api.getOrderTracking(orderId);
      setTracking(updatedTrack);
      showToast("info", "Order cancelled.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Loading order tracking..." />;
  }

  if (error || !order || !tracking) {
    return (
      <div className="space-y-4">
        <Link to="/orders" className="btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Back to orders
        </Link>
        <ErrorBanner message={error || "Order not found."} onRetry={() => loadOrder()} />
      </div>
    );
  }

  const isCancelled = tracking.status === "CANCELLED";
  const currentStepIdx = LIFECYCLE_STEPS.indexOf(
    tracking.status as (typeof LIFECYCLE_STEPS)[number]
  );
  const handleSaveAddress = async () => {
    if (draftAddress.trim().length < 5) {
      showToast("error", "Delivery address must be at least 5 characters.");
      return;
    }
    setSavingAddress(true);
    try {
      const { order: updated } = await api.updateOrderAddress(orderId, draftAddress.trim());
      setOrder(updated);
      const { tracking: updatedTrack } = await api.getOrderTracking(orderId);
      setTracking(updatedTrack);
      setEditingAddress(false);
      showToast("success", "Delivery address updated.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not update address.");
    } finally {
      setSavingAddress(false);
    }
  };

  const canCancel = tracking.allowedNextStatuses.includes("CANCELLED");
  const canEditAddress = tracking.status === "PLACED" || tracking.status === "CONFIRMED";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-600 hover:text-brand-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to orders
        </Link>
        <button
          type="button"
          onClick={() => loadOrder(true)}
          disabled={refreshing}
          className="btn-secondary px-3 py-1.5 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh status
        </button>
      </div>

      {justPlaced && (
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div>
            <p className="font-bold">Order confirmed!</p>
            <p className="text-sm text-emerald-800">
              Your order <span className="font-mono font-semibold">{order.orderNumber}</span> has
              been saved to SQLite and is now being tracked below.
            </p>
          </div>
        </div>
      )}

      {/* Tracking Card */}
      <div className="card space-y-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold text-zinc-500">{order.orderNumber}</p>
            <h1 className="mt-1 text-2xl font-extrabold text-zinc-900">{order.restaurantName}</h1>
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-zinc-500">
              <Clock className="h-3.5 w-3.5" />
              Placed {formatDateTime(order.createdAt)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full border px-3 py-1 text-xs font-bold ${
                isCancelled
                  ? "border-rose-200 bg-rose-50 text-rose-700"
                  : tracking.status === "DELIVERED"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-brand-200 bg-brand-50 text-brand-700"
              }`}
            >
              {formatOrderStatus(tracking.status)}
            </span>
            {canCancel && (
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancel}
                className="btn-danger px-3 py-1.5 text-xs"
              >
                <XCircle className="h-3.5 w-3.5" />
                {cancelling ? "Cancelling..." : "Cancel"}
              </button>
            )}
          </div>
        </div>

        {/* Stepper */}
        {!isCancelled && (
          <div className="grid grid-cols-5 gap-2">
            {LIFECYCLE_STEPS.map((step, idx) => {
              const reached = currentStepIdx >= idx;
              return (
                <div key={step} className="space-y-1.5 text-center">
                  <div
                    className={`h-2 w-full rounded-full ${reached ? "bg-brand-600" : "bg-zinc-200"}`}
                  />
                  <p
                    className={`text-[11px] font-semibold ${
                      reached ? "text-zinc-900" : "text-zinc-400"
                    }`}
                  >
                    {formatOrderStatus(step)}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {/* History Timeline */}
        <div className="space-y-2 border-t border-zinc-100 pt-4">
          <h2 className="text-xs font-bold uppercase tracking-wide text-zinc-500">
            Status Timeline
          </h2>
          <ol className="space-y-2 text-sm">
            {tracking.statusHistory.map((ev, idx) => (
              <li key={`${ev.status}-${idx}`} className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-zinc-800">
                  {formatOrderStatus(ev.status)}
                  {ev.note ? <span className="font-normal text-zinc-500"> — {ev.note}</span> : null}
                </span>
                <span className="text-xs text-zinc-500">{formatDateTime(ev.timestamp)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* Items & Delivery Details */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="card space-y-4 p-5">
          <h2 className="text-base font-bold text-zinc-900">Order Summary</h2>
          <ul className="divide-y divide-zinc-100 text-sm">
            {order.items.map((item) => (
              <li key={item.menuItemId} className="flex justify-between py-2">
                <span>
                  <strong>{item.quantity}×</strong> {item.name}
                </span>
                <span className="font-semibold">
                  {formatCurrency(item.lineTotal, order.currency)}
                </span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1.5 border-t border-zinc-200 pt-3 text-sm">
            <div className="flex justify-between text-zinc-600">
              <dt>Subtotal</dt>
              <dd>{formatCurrency(order.subtotal, order.currency)}</dd>
            </div>
            <div className="flex justify-between text-zinc-600">
              <dt>Delivery fee</dt>
              <dd>{formatCurrency(order.deliveryFee, order.currency)}</dd>
            </div>
            <div className="flex justify-between text-base font-extrabold text-zinc-900">
              <dt>Total</dt>
              <dd>{formatCurrency(order.total, order.currency)}</dd>
            </div>
          </dl>
        </div>

        <div className="space-y-4">
          <div className="card space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900">
                <MapPin className="h-4 w-4 text-brand-600" />
                Delivery Address
              </h2>
              {canEditAddress && !editingAddress && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftAddress(order.deliveryAddress);
                    setEditingAddress(true);
                  }}
                  className="text-xs font-semibold text-brand-600 hover:underline"
                >
                  Edit
                </button>
              )}
            </div>
            {editingAddress ? (
              <div className="space-y-2.5">
                <textarea
                  rows={2}
                  value={draftAddress}
                  onChange={(e) => setDraftAddress(e.target.value)}
                  className="input-field resize-none"
                  aria-label="Edit delivery address"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={savingAddress}
                    onClick={handleSaveAddress}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    {savingAddress ? "Saving..." : "Save Address"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingAddress(false)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-zinc-700">{order.deliveryAddress}</p>
            )}
          </div>

          <div className="card space-y-3 p-5">
            <h2 className="text-sm font-bold text-zinc-900">Guardrail Snapshot at Checkout</h2>
            <GuardrailPanel guardrails={order.guardrailSnapshot} />
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { ArrowRight, Package } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorBanner, LoadingSpinner } from "../../components/StatusStates";
import { api } from "../../services/api";
import { formatCurrency, formatDateTime, formatOrderStatus } from "../../services/format";
import type { OrderRecord } from "../../services/types";

function statusBadgeClass(status: string): string {
  switch (status) {
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "CANCELLED":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "OUT_FOR_DELIVERY":
    case "PREPARING":
      return "bg-amber-50 text-amber-800 border-amber-200";
    default:
      return "bg-brand-50 text-brand-700 border-brand-200";
  }
}

export function OrdersPage() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getOrders({ page: 1, limit: 30 });
      setOrders(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, []);

  if (loading) {
    return <LoadingSpinner label="Loading your order history..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-zinc-900 sm:text-3xl">Your Orders</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Private order history and live status tracking
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadOrders} />}

      {orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="Once you confirm an order via the web app or Genie AI, it will appear here for tracking."
          action={
            <Link to="/restaurants" className="btn-primary">
              Start ordering
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <Link
              key={order.id}
              to={`/orders/${order.id}`}
              className="card flex flex-wrap items-center justify-between gap-4 p-5 transition hover:border-brand-300 hover:shadow-lift"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Package className="h-4 w-4 text-brand-600" />
                  <span className="font-mono text-sm font-bold text-zinc-900">
                    {order.orderNumber}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusBadgeClass(order.status)}`}
                  >
                    {formatOrderStatus(order.status)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-zinc-800">{order.restaurantName}</p>
                <p className="text-xs text-zinc-500">
                  {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} ·{" "}
                  {formatDateTime(order.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <span className="text-base font-extrabold text-zinc-900">
                  {formatCurrency(order.total, order.currency)}
                </span>
                <ArrowRight className="h-4 w-4 text-zinc-400" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

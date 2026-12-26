import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bot,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/AuthContext";
import { useCart } from "../../app/CartContext";
import { useToast } from "../../app/ToastContext";
import { GuardrailPanel } from "../../components/GuardrailPanel";
import { EmptyState, ErrorBanner } from "../../components/StatusStates";
import { api } from "../../services/api";
import { formatCurrency } from "../../services/format";
import type {
  ConversationSummary,
  GenieToolAction,
  OrderPreview,
} from "../../services/types";

interface DisplayMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolActions?: GenieToolAction[];
}

const SUGGESTED_PROMPTS = [
  "Find vegetarian food under ₹200.",
  "Find restaurants offering North Indian food.",
  "Suggest dosa in Bengaluru.",
  "Show my cart.",
  "Track my order.",
];

export function GenieChatPage() {
  const { isAuthenticated, user } = useAuth();
  const { refreshCart } = useCart();
  const { showToast } = useToast();
  const endRef = useRef<HTMLDivElement | null>(null);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [pendingCheckout, setPendingCheckout] = useState<OrderPreview | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConversations = async () => {
    if (!isAuthenticated) return;
    try {
      const res = await api.listConversations({ page: 1, limit: 20 });
      setConversations(res.items);
    } catch {
      // Ignore sidebar refresh errors silently
    }
  };

  useEffect(() => {
    void loadConversations();
  }, [isAuthenticated]);

  useEffect(() => {
    if (typeof endRef.current?.scrollIntoView === "function") {
      endRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, sending]);

  if (!isAuthenticated) {
    return (
      <EmptyState
        title="Sign in to chat with Genie AI"
        description="Genie connects to our Streamable HTTP MCP server using your private JWT so your allergies, budget cap, cart, and orders stay isolated."
        action={
          <div className="flex gap-2">
            <Link to="/login" state={{ from: "/genie" }} className="btn-primary">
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

  const openConversation = async (conversationId: string) => {
    setLoadingConv(true);
    setError(null);
    try {
      const res = await api.getConversation(conversationId);
      setActiveId(conversationId);
      setPendingCheckout(res.conversation.pendingCheckout);
      const display: DisplayMessage[] = res.messages
        .filter((m) => (m.role === "user" || m.role === "assistant") && m.content.trim().length > 0)
        .map((m) => ({
          id: m.id,
          role: m.role as "user" | "assistant",
          content: m.content,
        }));
      setMessages(display);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversation.");
    } finally {
      setLoadingConv(false);
    }
  };

  const startNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setPendingCheckout(null);
    setError(null);
  };

  const handleDeleteConversation = async (conversationId: string) => {
    try {
      await api.deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeId === conversationId) startNewChat();
      showToast("info", "Conversation deleted.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not delete conversation.");
    }
  };

  const sendText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    setError(null);
    setInput("");
    const optimisticId = `local-${Date.now()}`;
    setMessages((prev) => [...prev, { id: optimisticId, role: "user", content: trimmed }]);
    setSending(true);

    try {
      const res = await api.sendChatMessage({
        ...(activeId ? { conversationId: activeId } : {}),
        message: trimmed,
      });
      setActiveId(res.conversationId);
      setPendingCheckout(res.pendingCheckout);
      setMessages((prev) => [
        ...prev,
        {
          id: `reply-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          toolActions: res.toolActions,
        },
      ]);
      // Keep header cart badge in sync when Genie modifies the cart or places an order
      if (
        res.toolActions.some((t) =>
          ["add_to_cart", "update_cart", "remove_cart_item", "place_order"].includes(t.toolName)
        )
      ) {
        await refreshCart();
      }
      await loadConversations();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setError(
        err instanceof Error
          ? err.message
          : "Genie could not complete your request. Check that both the MCP server and LLM key are configured."
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendText(input);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
      {/* Sidebar */}
      <aside className="card flex flex-col p-4 lg:h-[calc(100vh-12rem)]">
        <button type="button" onClick={startNewChat} className="btn-primary w-full">
          <MessageSquarePlus className="h-4 w-4" />
          New Genie Chat
        </button>

        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
          <p className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
            Active Safety Profile
          </p>
          <p className="mt-1">
            Allergies:{" "}
            <strong>
              {user?.safetyProfile.allergies.length
                ? user.safetyProfile.allergies.join(", ")
                : "None"}
            </strong>
          </p>
          <p>
            Budget cap:{" "}
            <strong>
              {user?.safetyProfile.budgetCapAmount != null
                ? formatCurrency(
                    user.safetyProfile.budgetCapAmount,
                    user.safetyProfile.budgetCurrency
                  )
                : "Not set"}
            </strong>
          </p>
        </div>

        <h2 className="mt-4 text-xs font-bold uppercase tracking-wide text-zinc-500">
          Conversations
        </h2>
        <div className="mt-2 flex-1 space-y-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="py-3 text-xs text-zinc-400">No saved conversations yet.</p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs transition ${
                  activeId === conv.id
                    ? "bg-brand-50 font-semibold text-brand-800"
                    : "text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                <button
                  type="button"
                  onClick={() => openConversation(conv.id)}
                  className="flex-1 truncate text-left"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteConversation(conv.id)}
                  className="rounded p-1 text-zinc-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                  aria-label={`Delete conversation ${conv.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main chat window */}
      <section className="card flex min-h-[540px] flex-col overflow-hidden lg:col-span-3 lg:h-[calc(100vh-12rem)]">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white">
              <Bot className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-sm font-extrabold text-zinc-900">Genie AI Ordering Assistant</h1>
              <p className="text-[11px] text-zinc-500">
                Connected to Twiggy MCP Server (Streamable HTTP) · Multi-turn memory
              </p>
            </div>
          </div>
          <Link to="/cart" className="btn-secondary px-3 py-1.5 text-xs">
            View Cart
          </Link>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {loadingConv ? (
            <div className="flex justify-center py-12 text-zinc-500">
              <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto max-w-xl py-8 text-center">
              <h2 className="text-lg font-extrabold text-zinc-900">
                What are you craving today, {user?.name}?
              </h2>
              <p className="mt-1 text-sm text-zinc-600">
                Genie only recommends real dishes from the official dataset and always asks before
                placing an order.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendText(prompt)}
                    className="rounded-full border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[75%] ${
                    msg.role === "user"
                      ? "bg-brand-600 text-white"
                      : "border border-zinc-200 bg-zinc-50 text-zinc-900"
                  }`}
                >
                  {msg.content}
                </div>

                {msg.toolActions && msg.toolActions.length > 0 && (
                  <div className="mt-1.5 flex max-w-[85%] flex-wrap gap-1.5">
                    {msg.toolActions.map((action, idx) => (
                      <span
                        key={`${action.toolName}-${idx}`}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                          action.isError
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        <Wrench className="h-2.5 w-2.5" />
                        MCP: {action.toolName}
                        {action.isError ? " (blocked/error)" : ""}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {pendingCheckout && (
            <div className="rounded-2xl border border-brand-200 bg-brand-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-zinc-900">
                  Order Preview — Explicit Confirmation Required
                </p>
                <span className="text-sm font-extrabold text-brand-700">
                  {formatCurrency(pendingCheckout.total, pendingCheckout.currency)}
                </span>
              </div>
              <ul className="space-y-1 text-xs text-zinc-700">
                {pendingCheckout.items.map((item) => (
                  <li key={item.menuItemId}>
                    {item.quantity}× {item.name} —{" "}
                    {formatCurrency(item.lineTotal, pendingCheckout.currency)}
                  </li>
                ))}
              </ul>
              <GuardrailPanel guardrails={pendingCheckout.guardrails} />
              <div className="flex flex-wrap gap-2">
                <Link to="/checkout" className="btn-primary px-3.5 py-2 text-xs">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Review & Confirm on Checkout Page
                </Link>
              </div>
            </div>
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
              Genie is thinking and running MCP tools...
            </div>
          )}

          {error && <ErrorBanner message={error} />}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-zinc-200 bg-white px-4 py-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            placeholder="Ask Genie (e.g., Find vegetarian food under ₹200)..."
            className="input-field flex-1"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="btn-primary px-4 py-2.5"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </section>
    </div>
  );
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api } from "../services/api";
import type { CartView } from "../services/types";
import { useAuth } from "./AuthContext";

interface CartContextValue {
  cart: CartView | null;
  itemCount: number;
  isLoading: boolean;
  refreshCart: () => Promise<void>;
  addItem: (input: {
    menuItemId: string;
    quantity: number;
    notes?: string;
    replaceRestaurantCart?: boolean;
  }) => Promise<CartView>;
  updateItem: (menuItemId: string, quantity: number, notes?: string) => Promise<CartView>;
  removeItem: (menuItemId: string) => Promise<CartView>;
  clearCart: () => Promise<void>;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const [cart, setCart] = useState<CartView | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated) {
      setCart(null);
      return;
    }
    setIsLoading(true);
    try {
      const { cart: nextCart } = await api.getCart();
      setCart(nextCart);
    } catch {
      // Leave current state untouched on transient failure
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void refreshCart();
  }, [refreshCart, user?.id, user?.safetyProfile.budgetCapAmount, user?.safetyProfile.allergies.join(",")]);

  const addItem = useCallback(
    async (input: {
      menuItemId: string;
      quantity: number;
      notes?: string;
      replaceRestaurantCart?: boolean;
    }) => {
      const { cart: nextCart } = await api.addToCart(input);
      setCart(nextCart);
      return nextCart;
    },
    []
  );

  const updateItem = useCallback(
    async (menuItemId: string, quantity: number, notes?: string) => {
      const { cart: nextCart } = await api.updateCartItem(menuItemId, { quantity, notes });
      setCart(nextCart);
      return nextCart;
    },
    []
  );

  const removeItem = useCallback(async (menuItemId: string) => {
    const { cart: nextCart } = await api.removeCartItem(menuItemId);
    setCart(nextCart);
    return nextCart;
  }, []);

  const clearCart = useCallback(async () => {
    const { cart: nextCart } = await api.clearCart();
    setCart(nextCart);
  }, []);

  const itemCount = useMemo(
    () => (cart?.items ?? []).reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      itemCount,
      isLoading,
      refreshCart,
      addItem,
      updateItem,
      removeItem,
      clearCart,
    }),
    [cart, itemCount, isLoading, refreshCart, addItem, updateItem, removeItem, clearCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}

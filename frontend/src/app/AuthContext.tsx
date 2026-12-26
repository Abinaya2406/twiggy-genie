import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  api,
  clearStoredTokens,
  getStoredAccessToken,
  getStoredRefreshToken,
  setOnAuthExpiredHandler,
  storeTokens,
} from "../services/api";
import type { UserPublicProfile } from "../services/types";

interface AuthContextValue {
  user: UserPublicProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<UserPublicProfile>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    safetyProfile?: {
      allergies?: string[];
      dietaryPreferences?: string[];
      budgetCapAmount?: number | null;
      budgetCurrency?: string | null;
      blockUnknownAllergens?: boolean;
    };
  }) => Promise<UserPublicProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setUser: (user: UserPublicProfile) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserPublicProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const handleExpired = useCallback(() => {
    setUser(null);
  }, []);

  useEffect(() => {
    setOnAuthExpiredHandler(handleExpired);
    return () => setOnAuthExpiredHandler(null);
  }, [handleExpired]);

  const refreshProfile = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token && !getStoredRefreshToken()) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const { user: profile } = await api.getMe();
      setUser(profile);
    } catch {
      clearStoredTokens();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login({ email, password });
    storeTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      safetyProfile?: {
        allergies?: string[];
        dietaryPreferences?: string[];
        budgetCapAmount?: number | null;
        budgetCurrency?: string | null;
        blockUnknownAllergens?: boolean;
      };
    }) => {
      const res = await api.register(input);
      storeTokens(res.accessToken, res.refreshToken);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const logout = useCallback(async () => {
    const refreshToken = getStoredRefreshToken();
    try {
      if (refreshToken && getStoredAccessToken()) {
        await api.logout(refreshToken);
      }
    } catch {
      // Clear local session regardless of network/expiry status
    } finally {
      clearStoredTokens();
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      refreshProfile,
      setUser,
    }),
    [user, isLoading, login, register, logout, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

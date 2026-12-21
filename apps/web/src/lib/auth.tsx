import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { hasPermission, type Permission, type SessionUser } from "@goat2caps/shared";
import { ApiError, clearCsrfToken, http, setCsrfToken, UNAUTHORIZED_EVENT } from "./api-client.js";

interface AuthState {
  status: "loading" | "signed-out" | "signed-in";
  user: SessionUser | null;
  can(permission: Permission): boolean;
  signedIn(user: SessionUser, csrfToken: string): void;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);
export const ME_QUERY_KEY = ["auth", "me"] as const;

/** Sesión actual desde /api/auth/me. Los permisos solo deciden qué se muestra; la API decide qué se permite. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      try {
        const data = await http.get<{ user: SessionUser; csrfToken: string }>("/api/auth/me");
        setCsrfToken(data.csrfToken);
        return data.user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    retry: false,
    staleTime: 60_000
  });

  useEffect(() => {
    const onUnauthorized = () => {
      clearCsrfToken();
      queryClient.setQueryData(ME_QUERY_KEY, null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [queryClient]);

  const user = me.data ?? null;
  const state: AuthState = {
    status: me.isPending ? "loading" : user ? "signed-in" : "signed-out",
    user,
    can: (permission) => (user ? hasPermission(user.permissions, permission) : false),
    signedIn(nextUser, csrfToken) {
      setCsrfToken(csrfToken);
      queryClient.setQueryData(ME_QUERY_KEY, nextUser);
    },
    async signOut() {
      try {
        await http.post("/api/auth/logout");
      } finally {
        clearCsrfToken();
        // Primero se marca la sesión como cerrada (el observador de /me sigue enlazado a su
        // consulta); luego se descartan los datos cacheados del panel. `clear()` desenlazaría
        // el observador y la app seguiría viendo al usuario anterior.
        queryClient.setQueryData(ME_QUERY_KEY, null);
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_QUERY_KEY[0] });
      }
    }
  };
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

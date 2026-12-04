import { useContext } from "react";
import { AuthContext, type AuthContextValue } from "./auth-context";

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

/** Usuário autenticado; só use dentro de rotas protegidas. */
export function useCurrentUser() {
  const { session } = useAuth();
  if (session.status !== "authenticated") throw new Error("useCurrentUser requires an authenticated session");
  return session.user;
}

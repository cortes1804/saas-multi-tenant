import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, setUnauthorizedHandler } from "../api/client";
import { authApi } from "../api/endpoints";
import { AuthContext, type AuthContextValue, type SessionState } from "./auth-context";

async function fetchSession(): Promise<SessionState> {
  try {
    return { status: "authenticated", user: await authApi.me() };
  } catch (error) {
    // 401 = sem sessão válida. Outros erros (servidor fora do ar) também levam ao login,
    // onde a próxima ação exibirá a mensagem de erro adequada.
    if (!(error instanceof ApiError) || error.status !== 401) console.warn("Session check failed");
    return { status: "anonymous" };
  }
}

/**
 * Guarda apenas os dados do usuário para a interface. A sessão real é o cookie httpOnly;
 * as permissões são sempre verificadas pelo backend.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: "loading" });

  useEffect(() => {
    // Sessão expirada (JWT de 1 h) durante o uso: volta ao estado anônimo e o ProtectedRoute leva ao login.
    setUnauthorizedHandler(() => setSession({ status: "anonymous" }));
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    // Sincroniza com o servidor ao abrir a aplicação (a sessão pode existir via cookie).
    void fetchSession().then((state) => active && setSession(state));
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      async login(email, password) {
        await authApi.login(email, password);
        setSession(await fetchSession());
      },
      async register(input) {
        const user = await authApi.register(input);
        setSession({ status: "authenticated", user });
      },
      async logout() {
        await authApi.logout();
        setSession({ status: "anonymous" });
      },
    }),
    [session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

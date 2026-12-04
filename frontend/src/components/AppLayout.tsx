import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { describeError } from "../api/client";
import { useAuth, useCurrentUser } from "../auth/useAuth";

export function AppLayout() {
  const user = useCurrentUser();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [logoutError, setLogoutError] = useState<string | null>(null);

  async function handleLogout() {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(describeError(error));
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Pular para o conteúdo
      </a>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">◆</span>
          <span>{user.company.name}</span>
        </div>
        <nav aria-label="Principal" className="nav">
          <NavLink to="/" end>Início</NavLink>
          <NavLink to="/products">Produtos</NavLink>
          <NavLink to="/chat">Assistente</NavLink>
        </nav>
        <div className="user-menu">
          <span className="user-name">
            {user.name} <span className={`badge badge-${user.role}`}>{user.role === "admin" ? "Admin" : "Usuário"}</span>
          </span>
          <button type="button" className="button button-ghost" onClick={handleLogout}>
            Sair
          </button>
        </div>
      </header>
      {logoutError && <div className="container"><div className="alert alert-error" role="alert">{logoutError}</div></div>}
      <main id="main" className="container">
        <Outlet />
      </main>
    </div>
  );
}

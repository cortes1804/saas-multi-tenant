import { useEffect, useState } from "react";
import { Link } from "react-router";
import { describeError } from "../api/client";
import { productsApi } from "../api/endpoints";
import { useCurrentUser } from "../auth/useAuth";
import { ErrorAlert } from "../components/Feedback";

export function DashboardPage() {
  const user = useCurrentUser();
  const [productCount, setProductCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    productsApi
      .list({ page: 1, limit: 1 })
      .then((page) => active && setProductCount(page.total))
      .catch((caught: unknown) => active && setError(describeError(caught)));
    return () => {
      active = false;
    };
  }, []);

  return (
    <section aria-labelledby="dashboard-title">
      <h1 id="dashboard-title">Olá, {user.name.split(" ")[0]}</h1>
      <p className="muted">
        Você está no ambiente da empresa <strong>{user.company.name}</strong>.
      </p>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="grid">
        <article className="card stat">
          <h2>Produtos cadastrados</h2>
          <p className="stat-value" aria-live="polite">{productCount ?? (error ? "—" : "…")}</p>
          <Link to="/products">Ver catálogo →</Link>
        </article>
        <article className="card stat">
          <h2>Seu perfil</h2>
          <p className="stat-value">{user.role === "admin" ? "Administrador" : "Usuário"}</p>
          <p className="muted">
            {user.role === "admin" ? "Pode criar, editar e excluir produtos." : "Pode visualizar produtos e usar o assistente."}
          </p>
        </article>
        <article className="card stat">
          <h2>Assistente de IA</h2>
          <p className="muted">Pergunte sobre preços, estoque e categorias do seu catálogo.</p>
          <Link to="/chat">Abrir assistente →</Link>
        </article>
      </div>
    </section>
  );
}

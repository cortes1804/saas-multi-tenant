import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ApiError, describeError } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { ErrorAlert } from "../components/Feedback";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError(null);
    try {
      await login(String(form.get("email")), String(form.get("password")));
      const from: unknown = location.state?.from;
      navigate(typeof from === "string" ? from : "/", { replace: true });
    } catch (caught) {
      // No login, 401 significa credenciais erradas (a mensagem genérica de 401 fala de sessão expirada).
      setError(caught instanceof ApiError && caught.status === 401 ? "E-mail ou senha inválidos." : describeError(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit} noValidate={false}>
        <h1>Entrar</h1>
        <p className="muted">Acesse o catálogo da sua empresa.</p>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <label className="field">
          <span>E-mail</span>
          <input name="email" type="email" autoComplete="email" required maxLength={254} />
        </label>
        <label className="field">
          <span>Senha</span>
          <input name="password" type="password" autoComplete="current-password" required maxLength={128} />
        </label>
        <button className="button button-primary" type="submit" disabled={submitting}>
          {submitting ? "Entrando…" : "Entrar"}
        </button>
        <p className="muted">
          Ainda não tem conta? <Link to="/register">Cadastre sua empresa</Link>
        </p>
      </form>
    </div>
  );
}

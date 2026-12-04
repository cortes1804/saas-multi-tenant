import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError, describeError } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { ErrorAlert } from "../components/Feedback";

const FIELD_LABELS: Record<string, string> = {
  companyName: "Nome da empresa",
  name: "Seu nome",
  email: "E-mail",
  password: "Senha",
};

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError(null);
    setFieldErrors([]);
    try {
      await register({
        companyName: String(form.get("companyName")),
        name: String(form.get("name")),
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      navigate("/", { replace: true });
    } catch (caught) {
      setError(describeError(caught));
      if (caught instanceof ApiError) setFieldErrors(caught.issues.map((issue) => issue.path));
    } finally {
      setSubmitting(false);
    }
  }

  const invalid = (field: string) => fieldErrors.includes(field) || undefined;

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit}>
        <h1>Cadastrar empresa</h1>
        <p className="muted">Cria uma nova empresa e você como administrador(a).</p>
        {error && (
          <ErrorAlert>
            {error}
            {fieldErrors.length > 0 && ` Campos: ${fieldErrors.map((field) => FIELD_LABELS[field] ?? field).join(", ")}.`}
          </ErrorAlert>
        )}
        <label className="field">
          <span>{FIELD_LABELS.companyName}</span>
          <input name="companyName" required minLength={2} maxLength={120} aria-invalid={invalid("companyName")} />
        </label>
        <label className="field">
          <span>{FIELD_LABELS.name}</span>
          <input name="name" autoComplete="name" required minLength={2} maxLength={120} aria-invalid={invalid("name")} />
        </label>
        <label className="field">
          <span>{FIELD_LABELS.email}</span>
          <input name="email" type="email" autoComplete="email" required maxLength={254} aria-invalid={invalid("email")} />
        </label>
        <label className="field">
          <span>{FIELD_LABELS.password}</span>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            aria-describedby="password-hint"
            aria-invalid={invalid("password")}
          />
          <small id="password-hint" className="muted">Mínimo de 8 caracteres.</small>
        </label>
        <button className="button button-primary" type="submit" disabled={submitting}>
          {submitting ? "Cadastrando…" : "Criar conta"}
        </button>
        <p className="muted">
          Já tem conta? <Link to="/login">Entrar</Link>
        </p>
      </form>
    </div>
  );
}

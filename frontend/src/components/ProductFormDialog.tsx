import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, describeError } from "../api/client";
import type { Product, ProductInput } from "../api/types";
import { centsToInput, parseMoneyToCents } from "../utils/money";
import { ErrorAlert } from "./Feedback";

interface Props {
  product: Product | null; // null = criação
  onClose(): void;
  onSubmit(input: ProductInput): Promise<void>;
}

/** Formulário em <dialog> nativo: foco preso no modal, Esc fecha, acessível por padrão. */
export function ProductFormDialog({ product, onClose, onSubmit }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const priceInCents = parseMoneyToCents(String(form.get("price")));
    if (priceInCents === null) {
      setError("Preço inválido. Use o formato 19,90.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        name: String(form.get("name")).trim(),
        category: String(form.get("category")).trim(),
        description: String(form.get("description")).trim(),
        priceInCents,
        stock: Number(form.get("stock")),
      });
    } catch (caught) {
      const issues = caught instanceof ApiError ? caught.issues.map((issue) => issue.path).join(", ") : "";
      setError(describeError(caught) + (issues ? ` Campos: ${issues}.` : ""));
      setSubmitting(false);
    }
  }

  return (
    <dialog ref={dialogRef} className="dialog" onClose={onClose} aria-labelledby="product-dialog-title">
      <form onSubmit={handleSubmit} className="dialog-body">
        <h2 id="product-dialog-title">{product ? "Editar produto" : "Novo produto"}</h2>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <label className="field">
          <span>Nome</span>
          <input name="name" required maxLength={120} defaultValue={product?.name} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Categoria</span>
            <input name="category" required maxLength={60} defaultValue={product?.category} />
          </label>
          <label className="field">
            <span>Preço (R$)</span>
            <input
              name="price"
              inputMode="decimal"
              required
              placeholder="19,90"
              defaultValue={product ? centsToInput(product.priceInCents) : ""}
            />
          </label>
          <label className="field">
            <span>Estoque</span>
            <input name="stock" type="number" min={0} step={1} required defaultValue={product?.stock ?? 0} />
          </label>
        </div>
        <label className="field">
          <span>Descrição</span>
          <textarea name="description" rows={3} maxLength={1000} defaultValue={product?.description} />
        </label>
        <div className="dialog-actions">
          <button type="button" className="button button-ghost" onClick={() => dialogRef.current?.close()}>
            Cancelar
          </button>
          <button type="submit" className="button button-primary" disabled={submitting}>
            {submitting ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

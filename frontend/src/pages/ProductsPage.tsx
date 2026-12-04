import { useEffect, useState, type FormEvent } from "react";
import { describeError } from "../api/client";
import { productsApi } from "../api/endpoints";
import type { Page, Product, ProductInput } from "../api/types";
import { useCurrentUser } from "../auth/useAuth";
import { EmptyState, ErrorAlert, LoadingState } from "../components/Feedback";
import { ProductFormDialog } from "../components/ProductFormDialog";
import { formatCents } from "../utils/money";

const PAGE_SIZE = 10;

type Editing = { mode: "closed" } | { mode: "create" } | { mode: "edit"; product: Product };

export function ProductsPage() {
  const user = useCurrentUser();
  // Controle visual apenas: o backend é quem garante o 403 para usuários comuns.
  const canManage = user.role === "admin";

  const [query, setQuery] = useState({ page: 1, search: "" });
  const [reloadCount, setReloadCount] = useState(0);
  const [data, setData] = useState<Page<Product> | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>({ mode: "closed" });

  // Carregamento derivado: está carregando enquanto a última resposta não corresponde à consulta atual.
  const requestKey = JSON.stringify({ ...query, reloadCount });
  const loading = settledKey !== requestKey;
  const reload = () => setReloadCount((count) => count + 1);

  useEffect(() => {
    let active = true;
    productsApi
      .list({ page: query.page, limit: PAGE_SIZE, search: query.search || undefined })
      .then((page) => {
        if (!active) return;
        setData(page);
        setError(null);
      })
      .catch((caught: unknown) => active && setError(describeError(caught)))
      .finally(() => active && setSettledKey(requestKey));
    return () => {
      active = false;
    };
  }, [query, requestKey]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("search") ?? "").trim();
    setNotice(null);
    setQuery({ page: 1, search: term });
  }

  async function handleSave(input: ProductInput) {
    setNotice(null);
    if (editing.mode === "edit") {
      await productsApi.update(editing.product.id, input);
      setNotice(`Produto "${input.name}" atualizado.`);
    } else {
      await productsApi.create(input);
      setNotice(`Produto "${input.name}" criado.`);
    }
    setEditing({ mode: "closed" });
    reload();
  }

  async function handleDelete(product: Product) {
    if (!window.confirm(`Excluir o produto "${product.name}"? Esta ação não pode ser desfeita.`)) return;
    setError(null);
    setNotice(null);
    try {
      await productsApi.remove(product.id);
      setNotice(`Produto "${product.name}" excluído.`);
      // Se a página ficou vazia, volta uma página.
      if (data && data.items.length === 1 && query.page > 1) setQuery({ ...query, page: query.page - 1 });
      else reload();
    } catch (caught) {
      setError(describeError(caught));
    }
  }

  return (
    <section aria-labelledby="products-title">
      <div className="page-header">
        <h1 id="products-title">Produtos</h1>
        {canManage && (
          <button type="button" className="button button-primary" onClick={() => setEditing({ mode: "create" })}>
            + Novo produto
          </button>
        )}
      </div>

      <form className="search" role="search" onSubmit={handleSearch}>
        <label htmlFor="product-search" className="visually-hidden">Buscar produtos</label>
        <input id="product-search" name="search" type="search" placeholder="Buscar por nome, descrição ou categoria" maxLength={100} defaultValue={query.search} />
        <button type="submit" className="button">Buscar</button>
      </form>

      <div aria-live="polite">{notice && <div className="alert alert-success">{notice}</div>}</div>
      {error && <ErrorAlert>{error}</ErrorAlert>}

      {loading && !data ? (
        <LoadingState label="Carregando produtos…" />
      ) : data && data.items.length === 0 ? (
        <EmptyState title={query.search ? "Nenhum produto encontrado para a busca." : "Nenhum produto cadastrado."}>
          {canManage && !query.search && <p className="muted">Use “Novo produto” para começar.</p>}
        </EmptyState>
      ) : data ? (
        <>
          <div className="table-wrapper" aria-busy={loading}>
            <table className="table">
              <caption className="visually-hidden">Lista de produtos, página {data.page} de {data.totalPages}</caption>
              <thead>
                <tr>
                  <th scope="col">Nome</th>
                  <th scope="col">Categoria</th>
                  <th scope="col" className="numeric">Preço</th>
                  <th scope="col" className="numeric">Estoque</th>
                  {canManage && <th scope="col"><span className="visually-hidden">Ações</span></th>}
                </tr>
              </thead>
              <tbody>
                {data.items.map((product) => (
                  <tr key={product.id}>
                    <td data-label="Nome">
                      <strong>{product.name}</strong>
                      {product.description && <span className="cell-description">{product.description}</span>}
                    </td>
                    <td data-label="Categoria">{product.category}</td>
                    <td data-label="Preço" className="numeric">{formatCents(product.priceInCents)}</td>
                    <td data-label="Estoque" className="numeric">
                      {product.stock > 0 ? product.stock : <span className="badge badge-warning">Esgotado</span>}
                    </td>
                    {canManage && (
                      <td className="actions">
                        <button type="button" className="button button-small" onClick={() => setEditing({ mode: "edit", product })} aria-label={`Editar ${product.name}`}>
                          Editar
                        </button>
                        <button type="button" className="button button-small button-danger" onClick={() => handleDelete(product)} aria-label={`Excluir ${product.name}`}>
                          Excluir
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="pagination" aria-label="Paginação">
            <button type="button" className="button" disabled={query.page <= 1 || loading} onClick={() => setQuery({ ...query, page: query.page - 1 })}>
              ← Anterior
            </button>
            <span>
              Página {data.page} de {Math.max(data.totalPages, 1)} · {data.total} produto(s)
            </span>
            <button type="button" className="button" disabled={query.page >= data.totalPages || loading} onClick={() => setQuery({ ...query, page: query.page + 1 })}>
              Próxima →
            </button>
          </nav>
        </>
      ) : null}

      {editing.mode !== "closed" && (
        <ProductFormDialog
          product={editing.mode === "edit" ? editing.product : null}
          onClose={() => setEditing({ mode: "closed" })}
          onSubmit={handleSave}
        />
      )}
    </section>
  );
}

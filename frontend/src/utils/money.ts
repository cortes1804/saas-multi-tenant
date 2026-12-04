const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatCents(cents: number): string {
  return currency.format(cents / 100);
}

/** Converte "1.234,56" ou "19.90" em centavos inteiros; null se inválido. */
export function parseMoneyToCents(value: string): number | null {
  const normalized = value.trim().replace(/\s|R\$/g, "");
  if (!/^\d{1,3}(\.?\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(normalized)) return null;
  const decimal = normalized.includes(",") ? normalized.replace(/\./g, "").replace(",", ".") : normalized;
  const cents = Math.round(Number(decimal) * 100);
  return Number.isFinite(cents) ? cents : null;
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatCents(cents: number): string {
  return currency.format(cents / 100);
}

const PT_BR_WITH_DECIMALS = /^(\d{1,3}(\.\d{3})+|\d+),\d{1,2}$/; // 1.234,56 · 19,9
const PT_BR_THOUSANDS_ONLY = /^\d{1,3}(\.\d{3})+$/; // 1.500 · 1.234.567
const DOT_DECIMAL = /^\d+\.\d{1,2}$/; // 19.90 · 1.5
const INTEGER = /^\d+$/;

/**
 * Converte um valor digitado em reais para centavos inteiros, seguindo o padrão pt-BR:
 * ponto seguido de grupos de 3 dígitos é separador de milhar ("1.500" = R$ 1.500,00);
 * vírgula é separador decimal. "19.90" (1 ou 2 casas após o ponto) também é aceito como decimal.
 * Retorna null para formatos ambíguos ou inválidos.
 */
export function parseMoneyToCents(value: string): number | null {
  const normalized = value.trim().replace(/\s|R\$/g, "");
  let decimal: string;
  if (PT_BR_WITH_DECIMALS.test(normalized)) decimal = normalized.replace(/\./g, "").replace(",", ".");
  else if (PT_BR_THOUSANDS_ONLY.test(normalized)) decimal = normalized.replace(/\./g, "");
  else if (DOT_DECIMAL.test(normalized) || INTEGER.test(normalized)) decimal = normalized;
  else return null;
  const cents = Math.round(Number(decimal) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

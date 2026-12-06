import { z } from "zod";
import { limits } from "../../config/limits.js";
import { objectIdSchema } from "../../shared/object-id.js";
import { productRepository } from "../products/product.repository.js";
import type { LlmToolDefinition } from "./llm-client.js";

/**
 * Ferramentas somente de leitura expostas ao modelo.
 * - O contrato (nome, descrição, parameters) NÃO contém companyId.
 * - Os argumentos do modelo são validados por schemas estritos (Zod): qualquer campo extra,
 *   inclusive companyId, é rejeitado e a ferramenta não executa.
 * - O companyId chega pelo ToolExecutionContext, montado pelo backend a partir do usuário autenticado.
 */
export interface ToolExecutionContext {
  companyId: string;
}

export interface ToolExecutionResult {
  isError: boolean;
  content: string;
}

const { maxToolResults } = limits.chat;

const searchProductsArgsSchema = z.strictObject({
  query: z.string().trim().min(1).max(limits.search.maxTermLength).optional(),
  category: z.string().trim().min(1).max(limits.product.categoryMaxLength).optional(),
  minPriceInCents: z.number().int().min(0).optional(),
  maxPriceInCents: z.number().int().min(0).optional(),
  inStockOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(maxToolResults).optional(),
});

const getProductDetailsArgsSchema = z.strictObject({ productId: objectIdSchema });
const getCatalogSummaryArgsSchema = z.strictObject({});

export const productTools: LlmToolDefinition[] = [
  {
    name: "search_products",
    description:
      "Search the current company's product catalog. Matches the query against name, description and category " +
      "(plain text, case-insensitive). Prices are integers in cents (BRL). " +
      `Returns at most ${maxToolResults} products plus the total number of matches.`,
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Free-text term to search for. Omit to list products." },
        category: { type: "string", description: "Exact category name (case-insensitive)." },
        minPriceInCents: { type: "integer", minimum: 0 },
        maxPriceInCents: { type: "integer", minimum: 0 },
        inStockOnly: { type: "boolean", description: "Only products with stock > 0." },
        limit: { type: "integer", minimum: 1, maximum: maxToolResults },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_product_details",
    description: "Get full details of one product of the current company by its id (24-char hex id from search results).",
    parameters: {
      type: "object",
      properties: { productId: { type: "string", description: "Product id returned by search_products." } },
      required: ["productId"],
      additionalProperties: false,
    },
  },
  {
    name: "get_catalog_summary",
    description:
      "Get the categories of the current company's catalog with product count and total stock. " +
      `Returns at most ${maxToolResults} categories sorted by name; "truncated" is true when there are more.`,
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
];

const knownToolNames: ReadonlySet<string> = new Set(productTools.map((tool) => tool.name));

/** Evita repassar ao cliente nomes de ferramenta inventados pelo modelo. */
export function isKnownProductTool(name: string): boolean {
  return knownToolNames.has(name);
}

function ok(data: unknown): ToolExecutionResult {
  return { isError: false, content: JSON.stringify(data) };
}

function fail(reason: string): ToolExecutionResult {
  return { isError: true, content: JSON.stringify({ error: reason }) };
}

/** Executa uma ferramenta pedida pelo modelo, sempre no tenant do contexto. */
export async function executeProductTool(
  context: ToolExecutionContext,
  toolName: string,
  rawArguments: unknown,
): Promise<ToolExecutionResult> {
  switch (toolName) {
    case "search_products": {
      const parsed = searchProductsArgsSchema.safeParse(rawArguments);
      if (!parsed.success) return fail("invalid_arguments");
      const { query, limit, ...filters } = parsed.data;
      const page = await productRepository.list(
        context.companyId,
        { ...filters, search: query },
        { page: 1, limit: limit ?? maxToolResults },
      );
      return ok({
        totalMatches: page.total,
        returned: page.items.length,
        products: page.items.map(({ id, name, category, priceInCents, stock }) => ({
          id,
          name,
          category,
          priceInCents,
          stock,
        })),
      });
    }
    case "get_product_details": {
      const parsed = getProductDetailsArgsSchema.safeParse(rawArguments);
      if (!parsed.success) return fail("invalid_arguments");
      const product = await productRepository.findById(context.companyId, parsed.data.productId);
      if (!product) return fail("product_not_found");
      const { id, name, description, category, priceInCents, stock } = product;
      return ok({ id, name, description, category, priceInCents, stock });
    }
    case "get_catalog_summary": {
      const parsed = getCatalogSummaryArgsSchema.safeParse(rawArguments);
      if (!parsed.success) return fail("invalid_arguments");
      // Busca um a mais só para saber se a lista foi cortada, sem uma segunda consulta.
      const categories = await productRepository.summarizeByCategory(context.companyId, maxToolResults + 1);
      return ok({ categories: categories.slice(0, maxToolResults), truncated: categories.length > maxToolResults });
    }
    default:
      return fail("unknown_tool");
  }
}

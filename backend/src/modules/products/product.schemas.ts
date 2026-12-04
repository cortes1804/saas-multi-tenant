import { z } from "zod";
import { limits } from "../../config/limits.js";
import { objectIdSchema } from "../../shared/object-id.js";

const { product, pagination, search } = limits;

const productFields = {
  name: z.string().trim().min(1).max(product.nameMaxLength),
  description: z.string().trim().max(product.descriptionMaxLength),
  category: z.string().trim().min(1).max(product.categoryMaxLength),
  priceInCents: z.number().int().min(0).max(product.maxPrice * 100),
  stock: z.number().int().min(0).max(1_000_000),
};

// strictObject rejeita campos desconhecidos (ex.: companyId, _id) com 400, em vez de descartá-los.
export const createProductBodySchema = z.strictObject({
  ...productFields,
  description: productFields.description.default(""),
});

export const updateProductBodySchema = z
  .strictObject(productFields)
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, { message: "At least one field is required" });

export const productParamsSchema = z.strictObject({ productId: objectIdSchema });

export const listProductsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(pagination.maxLimit).default(pagination.defaultLimit),
  search: z.string().trim().max(search.maxTermLength).optional(),
  category: z.string().trim().max(product.categoryMaxLength).optional(),
});

export type CreateProductInput = z.infer<typeof createProductBodySchema>;
export type UpdateProductInput = z.infer<typeof updateProductBodySchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

import { NotFoundError } from "../../shared/errors/app-error.js";
import { productRepository, type Page, type ProductDto } from "./product.repository.js";
import type { CreateProductInput, ListProductsQuery, UpdateProductInput } from "./product.schemas.js";

export const productService = {
  list(companyId: string, query: ListProductsQuery): Promise<Page<ProductDto>> {
    const { page, limit, ...filters } = query;
    return productRepository.list(companyId, filters, { page, limit });
  },

  async getById(companyId: string, productId: string): Promise<ProductDto> {
    const product = await productRepository.findById(companyId, productId);
    // Inexistente e "de outro tenant" são indistinguíveis: ambos 404.
    if (!product) throw new NotFoundError("Product not found");
    return product;
  },

  create(companyId: string, input: CreateProductInput): Promise<ProductDto> {
    return productRepository.create(companyId, input);
  },

  async update(companyId: string, productId: string, changes: UpdateProductInput): Promise<ProductDto> {
    const product = await productRepository.update(companyId, productId, changes);
    if (!product) throw new NotFoundError("Product not found");
    return product;
  },

  async delete(companyId: string, productId: string): Promise<void> {
    const deleted = await productRepository.delete(companyId, productId);
    if (!deleted) throw new NotFoundError("Product not found");
  },
};

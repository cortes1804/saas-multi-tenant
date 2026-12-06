import { Types } from "mongoose";
import { escapeRegex } from "../../shared/escape-regex.js";
import { ProductModel } from "./product.model.js";
import type { CreateProductInput, UpdateProductInput } from "./product.schemas.js";

export interface ProductDto {
  id: string;
  name: string;
  description: string;
  category: string;
  priceInCents: number;
  stock: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductFilters {
  search?: string;
  category?: string;
  minPriceInCents?: number;
  maxPriceInCents?: number;
  inStockOnly?: boolean;
}

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CategorySummary {
  category: string;
  productCount: number;
  totalStock: number;
}

const PUBLIC_FIELDS = "name description category priceInCents stock createdAt updatedAt";

interface ProductProjection {
  _id: Types.ObjectId;
  name: string;
  description?: string | null;
  category: string;
  priceInCents: number;
  stock: number;
  createdAt: Date;
  updatedAt: Date;
}

function toDto(product: ProductProjection): ProductDto {
  return {
    id: product._id.toString(),
    name: product.name,
    description: product.description ?? "",
    category: product.category,
    priceInCents: product.priceInCents,
    stock: product.stock,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

/**
 * Monta o filtro SEMPRE a partir do companyId e de valores primitivos já validados.
 * Nenhum objeto vindo do cliente é usado diretamente como filtro (proteção contra NoSQL injection).
 */
function buildFilter(companyId: string, filters: ProductFilters) {
  const filter: Record<string, unknown> = { companyId: new Types.ObjectId(companyId) };
  if (filters.search) {
    const pattern = new RegExp(escapeRegex(filters.search), "i");
    filter.$or = [{ name: pattern }, { description: pattern }, { category: pattern }];
  }
  if (filters.category) {
    filter.category = new RegExp(`^${escapeRegex(filters.category)}$`, "i");
  }
  const priceRange: Record<string, number> = {};
  if (filters.minPriceInCents !== undefined) priceRange.$gte = filters.minPriceInCents;
  if (filters.maxPriceInCents !== undefined) priceRange.$lte = filters.maxPriceInCents;
  if (Object.keys(priceRange).length > 0) filter.priceInCents = priceRange;
  if (filters.inStockOnly) filter.stock = { $gt: 0 };
  return filter;
}

export const productRepository = {
  async list(
    companyId: string,
    filters: ProductFilters,
    pagination: { page: number; limit: number },
  ): Promise<Page<ProductDto>> {
    const filter = buildFilter(companyId, filters);
    const [products, total] = await Promise.all([
      ProductModel.find(filter)
        .select(PUBLIC_FIELDS)
        .sort({ createdAt: -1, _id: -1 })
        .skip((pagination.page - 1) * pagination.limit)
        .limit(pagination.limit)
        .lean<ProductProjection[]>(),
      ProductModel.countDocuments(filter),
    ]);
    return {
      items: products.map(toDto),
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
    };
  },

  async findById(companyId: string, productId: string): Promise<ProductDto | null> {
    const product = await ProductModel.findOne({ _id: productId, companyId })
      .select(PUBLIC_FIELDS)
      .lean<ProductProjection>();
    return product ? toDto(product) : null;
  },

  async create(companyId: string, input: CreateProductInput): Promise<ProductDto> {
    const created = await ProductModel.create({ ...input, companyId });
    return toDto(created.toObject());
  },

  async update(companyId: string, productId: string, changes: UpdateProductInput): Promise<ProductDto | null> {
    const updated = await ProductModel.findOneAndUpdate(
      { _id: productId, companyId },
      { $set: changes },
      { returnDocument: "after", runValidators: true },
    )
      .select(PUBLIC_FIELDS)
      .lean<ProductProjection>();
    return updated ? toDto(updated) : null;
  },

  async delete(companyId: string, productId: string): Promise<boolean> {
    const result = await ProductModel.deleteOne({ _id: productId, companyId });
    return result.deletedCount === 1;
  },

  async summarizeByCategory(companyId: string, limit: number): Promise<CategorySummary[]> {
    // aggregate não aplica cast do schema: o companyId precisa ser convertido manualmente.
    return ProductModel.aggregate<CategorySummary>([
      { $match: { companyId: new Types.ObjectId(companyId) } },
      { $group: { _id: "$category", productCount: { $sum: 1 }, totalStock: { $sum: "$stock" } } },
      { $project: { _id: 0, category: "$_id", productCount: 1, totalStock: 1 } },
      { $sort: { category: 1 } },
      { $limit: limit },
    ]);
  },
};

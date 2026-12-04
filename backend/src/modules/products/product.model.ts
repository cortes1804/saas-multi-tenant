import { Schema, model, type InferSchemaType } from "mongoose";
import { limits } from "../../config/limits.js";

const { product } = limits;

const productSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, immutable: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: product.nameMaxLength },
    description: { type: String, trim: true, maxlength: product.descriptionMaxLength, default: "" },
    category: { type: String, required: true, trim: true, minlength: 1, maxlength: product.categoryMaxLength },
    // Preço em centavos (inteiro) para evitar erros de ponto flutuante.
    priceInCents: { type: Number, required: true, min: 0, max: product.maxPrice * 100, validate: Number.isInteger },
    stock: { type: Number, required: true, min: 0, validate: Number.isInteger },
  },
  { timestamps: true, strict: "throw" },
);

// Todos os índices começam por companyId: toda consulta é filtrada pelo tenant.
productSchema.index({ companyId: 1, createdAt: -1 });
productSchema.index({ companyId: 1, category: 1, priceInCents: 1 });

export type ProductDocument = InferSchemaType<typeof productSchema>;
export const ProductModel = model("Product", productSchema);

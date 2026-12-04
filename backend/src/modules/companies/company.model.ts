import { Schema, model, type InferSchemaType } from "mongoose";

const companySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  },
  { timestamps: true, strict: "throw" },
);

export type CompanyDocument = InferSchemaType<typeof companySchema>;
export const CompanyModel = model("Company", companySchema);

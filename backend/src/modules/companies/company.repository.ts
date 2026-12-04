import type { ClientSession } from "mongoose";
import { CompanyModel } from "./company.model.js";

export interface CompanySummary {
  id: string;
  name: string;
}

/**
 * A empresa é a raiz do tenant: o próprio _id é o companyId.
 * Só existem criação (no cadastro) e leitura do próprio tenant.
 */
export const companyRepository = {
  async create(name: string, session: ClientSession): Promise<CompanySummary> {
    const [company] = await CompanyModel.create([{ name }], { session });
    if (!company) {
      throw new Error("Company creation returned no document");
    }
    return { id: company._id.toString(), name: company.name };
  },

  async findById(companyId: string): Promise<CompanySummary | null> {
    const company = await CompanyModel.findOne({ _id: companyId }).select("name").lean();
    return company ? { id: company._id.toString(), name: company.name } : null;
  },
};

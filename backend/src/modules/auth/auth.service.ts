import mongoose from "mongoose";
import { ConflictError, NotFoundError, UnauthorizedError } from "../../shared/errors/app-error.js";
import { isDuplicateKeyError } from "../../shared/errors/error-utils.js";
import { companyRepository } from "../companies/company.repository.js";
import { userRepository } from "../users/user.repository.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";
import { getDummyHash, hashPassword, verifyPassword } from "./password.js";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
  company: { id: string; name: string };
}

export const authService = {
  /**
   * Cadastro público: SEMPRE cria uma empresa nova e seu primeiro admin, na mesma transação.
   * Não existe forma de ingressar numa empresa existente por este fluxo.
   */
  async register(input: RegisterInput): Promise<SessionUser> {
    const passwordHash = await hashPassword(input.password);
    try {
      return await mongoose.connection.transaction(async (session) => {
        const company = await companyRepository.create(input.companyName, session);
        const user = await userRepository.create(
          company.id,
          { name: input.name, email: input.email, passwordHash, role: "admin" },
          session,
        );
        return { id: user.id, name: user.name, email: user.email, role: user.role, company };
      });
    } catch (error: unknown) {
      if (isDuplicateKeyError(error)) {
        // Mensagem genérica: não ecoa o e-mail nem detalhes do índice.
        throw new ConflictError("Unable to register with the provided data");
      }
      throw error;
    }
  },

  /** Retorna o id do usuário autenticado ou lança 401 com mensagem única para e-mail e senha. */
  async login(input: LoginInput): Promise<string> {
    const credentials = await userRepository.findCredentialsByEmail(input.email);
    if (!credentials) {
      await verifyPassword(await getDummyHash(), input.password);
      throw new UnauthorizedError("Invalid email or password");
    }
    const isValid = await verifyPassword(credentials.passwordHash, input.password);
    if (!isValid) {
      throw new UnauthorizedError("Invalid email or password");
    }
    return credentials.id;
  },

  async getSessionUser(companyId: string, userId: string): Promise<SessionUser> {
    const [user, company] = await Promise.all([
      userRepository.findProfile(companyId, userId),
      companyRepository.findById(companyId),
    ]);
    if (!user || !company) {
      throw new NotFoundError("User not found");
    }
    return { id: user.id, name: user.name, email: user.email, role: user.role, company };
  },
};

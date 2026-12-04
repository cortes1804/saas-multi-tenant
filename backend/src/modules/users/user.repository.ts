import type { ClientSession } from "mongoose";
import type { AuthContext, UserRole } from "../../shared/http/auth-context.js";
import { UserModel } from "./user.model.js";

export interface UserProfile {
  id: string;
  companyId: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface UserCredentials {
  id: string;
  passwordHash: string;
}

interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}

/**
 * Exceções conscientes à regra "companyId como primeiro parâmetro":
 * findCredentialsByEmail (login) e findAuthContextById (resolução da sessão) acontecem
 * ANTES de o tenant ser conhecido; é justamente delas que o companyId é obtido.
 * Nenhuma delas é exposta a dados enviados para outro tenant: o e-mail é único globalmente
 * e o id vem de um token assinado pelo servidor.
 */
export const userRepository = {
  async create(companyId: string, user: NewUser, session: ClientSession): Promise<UserProfile> {
    const [created] = await UserModel.create([{ ...user, companyId }], { session });
    if (!created) {
      throw new Error("User creation returned no document");
    }
    return {
      id: created._id.toString(),
      companyId: created.companyId.toString(),
      name: created.name,
      email: created.email,
      role: created.role,
    };
  },

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const user = await UserModel.findOne({ email }).select("passwordHash").lean();
    return user ? { id: user._id.toString(), passwordHash: user.passwordHash } : null;
  },

  async findAuthContextById(userId: string): Promise<AuthContext | null> {
    const user = await UserModel.findOne({ _id: userId }).select("companyId role").lean();
    return user ? { userId: user._id.toString(), companyId: user.companyId.toString(), role: user.role } : null;
  },

  async findProfile(companyId: string, userId: string): Promise<UserProfile | null> {
    const user = await UserModel.findOne({ _id: userId, companyId }).select("companyId name email role").lean();
    return user
      ? {
          id: user._id.toString(),
          companyId: user.companyId.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
        }
      : null;
  },
};

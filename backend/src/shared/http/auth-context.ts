import type { Request } from "express";
import { UnauthorizedError } from "../errors/app-error.js";

export type UserRole = "admin" | "user";

/** Contexto do usuário autenticado, montado a partir do banco (nunca do token ou do cliente). */
export interface AuthContext {
  userId: string;
  companyId: string;
  role: UserRole;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

/** Obtém o contexto autenticado; falha explicitamente se a rota esqueceu o middleware. */
export function getAuth(request: Request): AuthContext {
  if (!request.auth) {
    throw new UnauthorizedError();
  }
  return request.auth;
}

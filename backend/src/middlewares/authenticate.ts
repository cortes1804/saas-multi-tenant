import type { NextFunction, Request, Response } from "express";
import { UnauthorizedError } from "../shared/errors/app-error.js";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../modules/auth/session-token.js";
import { userRepository } from "../modules/users/user.repository.js";

/**
 * Autentica pelo cookie de sessão. O token só fornece o id do usuário (sub);
 * papel e companyId são lidos do banco a cada requisição.
 */
export async function authenticate(request: Request, _response: Response, next: NextFunction): Promise<void> {
  const token: unknown = request.cookies?.[SESSION_COOKIE_NAME];
  if (typeof token !== "string" || token.length === 0) {
    throw new UnauthorizedError();
  }
  const userId = verifySessionToken(token);
  const authContext = await userRepository.findAuthContextById(userId);
  if (!authContext) {
    throw new UnauthorizedError();
  }
  request.auth = authContext;
  next();
}

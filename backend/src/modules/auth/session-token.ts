import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../../config/env.js";
import { limits } from "../../config/limits.js";
import { UnauthorizedError } from "../../shared/errors/app-error.js";
import { objectIdSchema } from "../../shared/object-id.js";

export const SESSION_COOKIE_NAME = "session";
const ALGORITHM = "HS256";

// O token carrega apenas sub, iat e exp. Papel e tenant nunca vêm do token.
const sessionPayloadSchema = z.object({
  sub: objectIdSchema,
  iat: z.number().int(),
  exp: z.number().int(),
});

export function signSessionToken(userId: string): string {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: userId,
    expiresIn: limits.session.tokenTtlSeconds,
  });
}

/** Valida assinatura, algoritmo (somente HS256) e expiração. Qualquer falha resulta em 401. */
export function verifySessionToken(token: string): string {
  let decoded: unknown;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: [ALGORITHM] });
  } catch {
    // Erro esperado (token inválido, expirado ou com algoritmo não permitido): vira 401 sem detalhes.
    throw new UnauthorizedError("Invalid or expired session");
  }
  const payload = sessionPayloadSchema.safeParse(decoded);
  if (!payload.success) {
    throw new UnauthorizedError("Invalid or expired session");
  }
  return payload.data.sub;
}

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { CookieOptions, NextFunction, Request, Response } from "express";
import { ForbiddenError } from "../shared/errors/app-error.js";

/**
 * CSRF por "signed double-submit cookie" (OWASP):
 * 1. GET /api/auth/csrf-token gera nonce aleatório e token = nonce.HMAC(segredo, nonce).
 * 2. O token vai num cookie httpOnly e também no corpo da resposta.
 * 3. Requisições que alteram estado devem repetir o token no header X-CSRF-Token.
 * Um site atacante não consegue ler a resposta nem definir o header cross-origin,
 * e não consegue forjar um token válido sem o segredo.
 */
export const CSRF_COOKIE_NAME = "csrf_token";
export const CSRF_HEADER_NAME = "x-csrf-token";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const NONCE_BYTES = 32;

function sign(secret: string, nonce: string): string {
  return createHmac("sha256", secret).update(nonce).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function createCsrfToken(secret: string): string {
  const nonce = randomBytes(NONCE_BYTES).toString("base64url");
  return `${nonce}.${sign(secret, nonce)}`;
}

export function isValidCsrfToken(secret: string, token: string): boolean {
  const [nonce, signature, ...rest] = token.split(".");
  if (!nonce || !signature || rest.length > 0) {
    return false;
  }
  return safeEqual(signature, sign(secret, nonce));
}

export const csrfCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/",
};

export function csrfProtection(secret: string) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (SAFE_METHODS.has(request.method)) {
      next();
      return;
    }
    const cookieToken: unknown = request.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = request.get(CSRF_HEADER_NAME);
    if (
      typeof cookieToken !== "string" ||
      !headerToken ||
      !safeEqual(cookieToken, headerToken) ||
      !isValidCsrfToken(secret, headerToken)
    ) {
      throw new ForbiddenError("Invalid CSRF token");
    }
    next();
  };
}

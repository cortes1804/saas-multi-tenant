import type { CookieOptions, Request, Response } from "express";
import { env } from "../../config/env.js";
import { limits } from "../../config/limits.js";
import { CSRF_COOKIE_NAME, createCsrfToken, csrfCookieOptions } from "../../middlewares/csrf.js";
import { getAuth } from "../../shared/http/auth-context.js";
import { parseInput } from "../../shared/http/parse-input.js";
import { loginBodySchema, registerBodySchema } from "./auth.schemas.js";
import { authService } from "./auth.service.js";
import { SESSION_COOKIE_NAME, signSessionToken } from "./session-token.js";

const sessionCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/",
};

function startSession(response: Response, userId: string): void {
  // O token vai SOMENTE no cookie httpOnly; nunca no corpo da resposta.
  response.cookie(SESSION_COOKIE_NAME, signSessionToken(userId), {
    ...sessionCookieOptions,
    maxAge: limits.session.tokenTtlSeconds * 1000,
  });
}

export const authController = {
  issueCsrfToken(_request: Request, response: Response): void {
    const csrfToken = createCsrfToken(env.CSRF_SECRET);
    response.cookie(CSRF_COOKIE_NAME, csrfToken, csrfCookieOptions);
    response.json({ csrfToken });
  },

  async register(request: Request, response: Response): Promise<void> {
    const input = parseInput(registerBodySchema, request.body);
    const user = await authService.register(input);
    startSession(response, user.id);
    response.status(201).json({ user });
  },

  async login(request: Request, response: Response): Promise<void> {
    const input = parseInput(loginBodySchema, request.body);
    const userId = await authService.login(input);
    startSession(response, userId);
    response.status(204).end();
  },

  logout(_request: Request, response: Response): void {
    response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions);
    response.status(204).end();
  },

  async me(request: Request, response: Response): Promise<void> {
    const { companyId, userId } = getAuth(request);
    response.json({ user: await authService.getSessionUser(companyId, userId) });
  },
};

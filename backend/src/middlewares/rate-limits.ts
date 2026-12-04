import rateLimit from "express-rate-limit";
import { limits } from "../config/limits.js";
import { TooManyRequestsError } from "../shared/errors/app-error.js";

function createLimiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, _response, next) => next(new TooManyRequestsError()),
  });
}

/** Cria instâncias novas a cada app (cada uma com seu próprio contador em memória). */
export type RateLimitConfig = { readonly [Key in keyof typeof limits.rateLimit]: number };

export function createRateLimiters(config: RateLimitConfig = limits.rateLimit) {
  return {
    global: createLimiter(config.windowMs, config.globalMax),
    login: createLimiter(config.windowMs, config.loginMax),
    register: createLimiter(config.windowMs, config.registerMax),
    chat: createLimiter(config.chatWindowMs, config.chatMax),
  };
}

export type RateLimiters = ReturnType<typeof createRateLimiters>;

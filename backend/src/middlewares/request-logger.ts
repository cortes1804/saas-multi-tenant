import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { logger } from "../shared/logger.js";

/** Registra cada requisição apenas com campos permitidos (sem body, query, cookies ou headers). */
export function requestLogger(request: Request, response: Response, next: NextFunction): void {
  const requestId = randomUUID();
  const startedAt = performance.now();
  response.locals.requestId = requestId;
  response.setHeader("X-Request-Id", requestId);

  response.on("finish", () => {
    logger.info({
      event: "request.completed",
      requestId,
      method: request.method,
      route: request.route ? request.baseUrl + request.route.path : "unmatched",
      status: response.statusCode,
      userId: request.auth?.userId,
      companyId: request.auth?.companyId,
      durationMs: Math.round(performance.now() - startedAt),
    });
  });
  next();
}

import type { NextFunction, Request, Response } from "express";
import { AppError, ValidationError } from "../shared/errors/app-error.js";
import { toSafeErrorLog } from "../shared/errors/error-utils.js";
import { logger } from "../shared/logger.js";

interface BodyParserError {
  type: string;
  status?: number;
}

function isBodyParserError(error: unknown): error is BodyParserError {
  return error instanceof Error && "type" in error && typeof error.type === "string";
}

export function notFoundHandler(_request: Request, response: Response): void {
  response.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
}

/** Handler central: traduz erros conhecidos em HTTP e oculta detalhes de falhas inesperadas. */
export function errorHandler(error: unknown, request: Request, response: Response, _next: NextFunction): void {
  if (error instanceof AppError) {
    const body: Record<string, unknown> = { code: error.code, message: error.message };
    if (error instanceof ValidationError && error.issues.length > 0) {
      body.issues = error.issues;
    }
    response.status(error.statusCode).json({ error: body });
    return;
  }

  if (isBodyParserError(error)) {
    if (error.type === "entity.too.large") {
      response.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request body too large" } });
      return;
    }
    if (error.type === "entity.parse.failed" || (error.status !== undefined && error.status >= 400 && error.status < 500)) {
      response.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Malformed request body" } });
      return;
    }
  }

  logger.error({
    event: "request.unhandled_error",
    requestId: response.locals.requestId,
    method: request.method,
    route: request.baseUrl + (request.route?.path ?? ""),
    userId: request.auth?.userId,
    companyId: request.auth?.companyId,
    ...toSafeErrorLog(error),
  });
  response.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
}

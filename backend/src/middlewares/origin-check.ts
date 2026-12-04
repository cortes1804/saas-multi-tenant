import type { NextFunction, Request, Response } from "express";
import { ForbiddenError } from "../shared/errors/app-error.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Camada adicional ao CSRF: requisições que alteram estado precisam de Origin permitido. */
export function originCheck(allowedOrigins: readonly string[]) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (SAFE_METHODS.has(request.method)) {
      next();
      return;
    }
    const origin = request.get("origin");
    if (!origin || !allowedOrigins.includes(origin)) {
      throw new ForbiddenError("Origin not allowed");
    }
    next();
  };
}

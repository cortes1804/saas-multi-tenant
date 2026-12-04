import type { NextFunction, Request, Response } from "express";
import { ForbiddenError } from "../shared/errors/app-error.js";
import { getAuth, type UserRole } from "../shared/http/auth-context.js";

export function requireRole(...allowedRoles: UserRole[]) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const auth = getAuth(request);
    if (!allowedRoles.includes(auth.role)) {
      throw new ForbiddenError();
    }
    next();
  };
}

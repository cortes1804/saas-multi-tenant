export interface ValidationIssue {
  path: string;
  message: string;
}

/** Base de todos os erros esperados da aplicação. O handler central converte em HTTP. */
export abstract class AppError extends Error {
  abstract readonly statusCode: number;
  abstract readonly code: string;
}

export class ValidationError extends AppError {
  readonly statusCode = 400;
  readonly code = "VALIDATION_ERROR";
  constructor(readonly issues: ValidationIssue[] = []) {
    super("Invalid request");
  }
}

export class UnauthorizedError extends AppError {
  readonly statusCode = 401;
  readonly code = "UNAUTHORIZED";
  constructor(message = "Authentication required") {
    super(message);
  }
}

export class ForbiddenError extends AppError {
  readonly statusCode = 403;
  readonly code = "FORBIDDEN";
  constructor(message = "Insufficient permissions") {
    super(message);
  }
}

export class CsrfError extends AppError {
  readonly statusCode = 403;
  readonly code = "CSRF_INVALID";
  constructor() {
    super("Invalid CSRF token");
  }
}

export class NotFoundError extends AppError {
  readonly statusCode = 404;
  readonly code = "NOT_FOUND";
  constructor(message = "Resource not found") {
    super(message);
  }
}

export class ConflictError extends AppError {
  readonly statusCode = 409;
  readonly code = "CONFLICT";
  constructor(message = "Request conflicts with an existing record") {
    super(message);
  }
}

export class ServiceUnavailableError extends AppError {
  readonly statusCode = 503;
  readonly code = "SERVICE_UNAVAILABLE";
  constructor(message = "Service temporarily unavailable") {
    super(message);
  }
}

export class BadGatewayError extends AppError {
  readonly statusCode = 502;
  readonly code = "UPSTREAM_ERROR";
  constructor(message = "Upstream service failed") {
    super(message);
  }
}

export class TooManyRequestsError extends AppError {
  readonly statusCode = 429;
  readonly code = "TOO_MANY_REQUESTS";
  constructor(message = "Too many requests, try again later") {
    super(message);
  }
}

export class ChatLimitError extends AppError {
  readonly statusCode = 422;
  readonly code = "CHAT_LIMIT_REACHED";
  constructor(message = "The assistant could not complete the request within the allowed steps") {
    super(message);
  }
}

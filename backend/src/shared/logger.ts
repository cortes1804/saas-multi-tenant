import pino from "pino";

/**
 * Logger estruturado. Chamadas devem passar apenas campos explicitamente permitidos
 * (event, requestId, method, route, status, userId, companyId, errorName, errorCode, durationMs).
 * O redact é uma segunda barreira caso algo sensível escape por engano.
 */
export const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : "info",
  base: undefined,
  redact: {
    paths: ["password", "passwordHash", "token", "cookie", "authorization", "*.password", "*.token"],
    remove: true,
  },
});

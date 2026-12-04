import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { limits } from "./config/limits.js";
import { csrfProtection } from "./middlewares/csrf.js";
import { errorHandler, notFoundHandler } from "./middlewares/error-handler.js";
import { originCheck } from "./middlewares/origin-check.js";
import { createRateLimiters, type RateLimitConfig } from "./middlewares/rate-limits.js";
import { requestLogger } from "./middlewares/request-logger.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createChatRouter } from "./modules/chat/chat.routes.js";
import { createChatService } from "./modules/chat/chat.service.js";
import { createGeminiLlmClient } from "./modules/chat/gemini-llm-client.js";
import type { LlmClient } from "./modules/chat/llm-client.js";
import { createProductRouter } from "./modules/products/product.routes.js";

export interface AppDependencies {
  llmClient?: LlmClient;
  rateLimitConfig?: RateLimitConfig;
}

export function createApp(dependencies: AppDependencies = {}): Express {
  const app = express();
  const rateLimiters = createRateLimiters(dependencies.rateLimitConfig);

  app.disable("x-powered-by");
  // Número de proxies confiáveis vem da configuração (0 = conexão direta). Nunca "true":
  // isso permitiria falsificar o IP via X-Forwarded-For e burlar o rate limiting.
  app.set("trust proxy", env.TRUST_PROXY_HOPS);

  app.use(helmet());
  app.use(
    cors({
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    }),
  );
  app.use(requestLogger);
  app.use(rateLimiters.global);
  app.use(express.json({ limit: limits.jsonBodyMaxSize }));
  app.use(cookieParser());

  // Defesas contra CSRF em toda requisição que altera estado: Origin permitido + token CSRF.
  app.use(originCheck(env.ALLOWED_ORIGINS));
  app.use(csrfProtection(env.CSRF_SECRET));

  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok" });
  });
  app.use("/api/auth", createAuthRouter(rateLimiters));
  app.use("/api/products", createProductRouter());
  app.use(
    "/api/chat",
    createChatRouter(createChatService(dependencies.llmClient ?? createGeminiLlmClient()), rateLimiters),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

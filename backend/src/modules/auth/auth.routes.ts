import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import type { RateLimiters } from "../../middlewares/rate-limits.js";
import { authController } from "./auth.controller.js";

export function createAuthRouter(rateLimiters: RateLimiters): Router {
  const router = Router();
  router.get("/csrf-token", authController.issueCsrfToken);
  router.post("/register", rateLimiters.register, authController.register);
  router.post("/login", rateLimiters.login, authController.login);
  router.post("/logout", authController.logout);
  router.get("/me", authenticate, authController.me);
  return router;
}

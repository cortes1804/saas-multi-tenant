import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import type { RateLimiters } from "../../middlewares/rate-limits.js";
import { requireRole } from "../../middlewares/require-role.js";
import { getAuth } from "../../shared/http/auth-context.js";
import { parseInput } from "../../shared/http/parse-input.js";
import { chatBodySchema } from "./chat.schemas.js";
import type { ChatService } from "./chat.service.js";

export function createChatRouter(chatService: ChatService, rateLimiters: RateLimiters): Router {
  const router = Router();
  router.post("/", authenticate, requireRole("admin", "user"), rateLimiters.chat, async (request, response) => {
    const { companyId, userId } = getAuth(request);
    const { messages } = parseInput(chatBodySchema, request.body);
    response.json(await chatService.reply({ companyId, userId }, messages));
  });
  return router;
}

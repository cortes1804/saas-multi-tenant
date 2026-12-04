import Anthropic from "@anthropic-ai/sdk";
import { env } from "../../config/env.js";
import { BadGatewayError, ServiceUnavailableError } from "../../shared/errors/app-error.js";
import { toSafeErrorLog } from "../../shared/errors/error-utils.js";
import { logger } from "../../shared/logger.js";

/** Contrato mínimo que o serviço de chat precisa. Permite testar o loop sem chamar o provedor. */
export interface LlmClient {
  createMessage(params: Anthropic.MessageCreateParamsNonStreaming, signal: AbortSignal): Promise<Anthropic.Message>;
}

export function createAnthropicLlmClient(): LlmClient {
  let client: Anthropic | undefined;

  return {
    async createMessage(params, signal) {
      if (!env.ANTHROPIC_API_KEY) {
        throw new ServiceUnavailableError("Chat assistant is not configured");
      }
      client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: env.LLM_TIMEOUT_MS, maxRetries: 1 });
      try {
        return await client.messages.create(params, { signal });
      } catch (error: unknown) {
        // Detalhes do provedor (mensagens, ids de requisição) não chegam ao cliente.
        logger.warn({ event: "llm.request_failed", ...toSafeErrorLog(error) });
        if (error instanceof Anthropic.RateLimitError) {
          throw new ServiceUnavailableError("Chat assistant is busy, try again shortly");
        }
        if (error instanceof Anthropic.APIConnectionTimeoutError || error instanceof Anthropic.APIUserAbortError) {
          throw new BadGatewayError("Chat assistant timed out");
        }
        throw new BadGatewayError("Chat assistant is unavailable");
      }
    },
  };
}

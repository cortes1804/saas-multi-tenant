import {
  ApiError,
  FinishReason,
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentConfig,
  type GenerateContentResponse,
} from "@google/genai";
import { env } from "../../config/env.js";
import { type AppError, BadGatewayError, ServiceUnavailableError } from "../../shared/errors/app-error.js";
import { toSafeErrorLog } from "../../shared/errors/error-utils.js";
import { logger } from "../../shared/logger.js";
import type { ChatMessage } from "./chat.schemas.js";
import type { LlmClient, LlmResponse, LlmToolCall, LlmToolResult } from "./llm-client.js";

/** Adapter do contrato LlmClient para a Gemini API (Google AI Studio), via SDK oficial @google/genai. */

const RETRY_ATTEMPTS = 2; // tentativa original + 1 retentativa (429, 408 e 5xx), sempre dentro do prazo total

const BLOCKED_FINISH_REASONS: ReadonlySet<FinishReason> = new Set([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.LANGUAGE,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.IMAGE_SAFETY,
]);

// Falhas do próprio function calling: a resposta não traz chamadas utilizáveis nem uma resposta final confiável.
const PROVIDER_ERROR_FINISH_REASONS: ReadonlySet<FinishReason> = new Set([
  FinishReason.MALFORMED_FUNCTION_CALL,
  FinishReason.UNEXPECTED_TOOL_CALL,
  FinishReason.TOO_MANY_TOOL_CALLS,
  FinishReason.MISSING_THOUGHT_SIGNATURE,
  FinishReason.MALFORMED_RESPONSE,
]);

export function toGeminiContents(history: ChatMessage[]): Content[] {
  return history.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));
}

/** Todos os resultados de uma rodada numa única mensagem, na ordem das chamadas. */
export function toFunctionResponseContent(results: LlmToolResult[]): Content {
  return {
    role: "user",
    parts: results.map(({ call, content, isError }) => ({
      functionResponse: {
        ...(call.id === undefined ? {} : { id: call.id }),
        name: call.name,
        response: isError ? { error: content } : { output: content },
      },
    })),
  };
}

export interface ParsedGeminiResponse {
  response: LlmResponse;
  /** Conteúdo do modelo a reenviar intacto na próxima chamada (preserva as assinaturas de raciocínio). */
  modelContent?: Content;
  /** Valor de enum do provedor, seguro para log (não contém dados do usuário). */
  finishReason?: FinishReason;
}

export function parseGeminiResponse(raw: Pick<GenerateContentResponse, "candidates" | "promptFeedback">): ParsedGeminiResponse {
  const candidate = raw.candidates?.[0];
  if (!candidate) {
    if (raw.promptFeedback?.blockReason) {
      return { response: { text: "", toolCalls: [], stopReason: "blocked" } };
    }
    throw new BadGatewayError("Chat assistant returned no answer");
  }

  const parts = candidate.content?.parts ?? [];
  const text = parts
    .filter((part) => typeof part.text === "string" && part.thought !== true)
    .map((part) => part.text)
    .join("")
    .trim();
  const toolCalls: LlmToolCall[] = [];
  let hasCallWithoutName = false;
  for (const part of parts) {
    if (!part.functionCall) continue;
    const { id, name, args } = part.functionCall;
    if (!name) {
      hasCallWithoutName = true;
      continue;
    }
    toolCalls.push({ ...(id ? { id } : {}), name, args: args ?? {} });
  }

  const finishReason = candidate.finishReason;
  const withReason = finishReason === undefined ? {} : { finishReason };
  if (hasCallWithoutName || (finishReason !== undefined && PROVIDER_ERROR_FINISH_REASONS.has(finishReason))) {
    return { response: { text: "", toolCalls: [], stopReason: "provider_error" }, ...withReason };
  }

  let stopReason: LlmResponse["stopReason"] = "end";
  if (toolCalls.length > 0) stopReason = "tool_use";
  else if (finishReason === FinishReason.MAX_TOKENS) stopReason = "max_tokens";
  else if (finishReason !== undefined && BLOCKED_FINISH_REASONS.has(finishReason)) stopReason = "blocked";

  return {
    response: { text, toolCalls, stopReason },
    ...(candidate.content ? { modelContent: candidate.content } : {}),
    ...withReason,
  };
}

/** Converte falhas do provedor em erros da aplicação, sem expor mensagens ou detalhes do provedor. */
export function toChatProviderError(error: unknown): AppError {
  logger.warn({
    event: "llm.request_failed",
    ...toSafeErrorLog(error),
    ...(error instanceof ApiError ? { providerStatus: error.status } : {}),
  });
  if (error instanceof ApiError && error.status === 429) {
    return new ServiceUnavailableError("Chat assistant is busy, try again shortly");
  }
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
    return new BadGatewayError("Chat assistant timed out");
  }
  return new BadGatewayError("Chat assistant is unavailable");
}

export function createGeminiLlmClient(): LlmClient {
  let client: GoogleGenAI | undefined;

  function getClient(): GoogleGenAI {
    if (!env.GEMINI_API_KEY) {
      throw new ServiceUnavailableError("Chat assistant is not configured");
    }
    client ??= new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      httpOptions: { timeout: env.LLM_TIMEOUT_MS, retryOptions: { attempts: RETRY_ATTEMPTS } },
    });
    return client;
  }

  return {
    createConversation({ systemPrompt, tools, history, signal }) {
      const contents = toGeminiContents(history);
      const config: GenerateContentConfig = {
        systemInstruction: systemPrompt,
        tools: [
          {
            functionDeclarations: tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              parametersJsonSchema: tool.parameters,
            })),
          },
        ],
        // O loop de tool calling é do backend: o SDK não executa funções sozinho.
        automaticFunctionCalling: { disable: true },
        maxOutputTokens: env.LLM_MAX_OUTPUT_TOKENS,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        abortSignal: signal,
      };

      async function generate(): Promise<LlmResponse> {
        const ai = getClient();
        let raw: GenerateContentResponse;
        try {
          raw = await ai.models.generateContent({ model: env.GEMINI_MODEL, contents: [...contents], config });
        } catch (error: unknown) {
          throw toChatProviderError(error);
        }
        const { response, modelContent, finishReason } = parseGeminiResponse(raw);
        if (response.stopReason === "provider_error") {
          logger.warn({ event: "llm.unusable_response", finishReason: finishReason ?? "MISSING_FUNCTION_NAME" });
        }
        if (modelContent) contents.push(modelContent);
        return response;
      }

      return {
        begin: generate,
        async continueWithToolResults(results) {
          contents.push(toFunctionResponseContent(results));
          return generate();
        },
      };
    },
  };
}

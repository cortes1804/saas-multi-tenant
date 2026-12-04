import { ApiError, BlockedReason, FinishReason } from "@google/genai";
import { describe, expect, it } from "vitest";
import {
  parseGeminiResponse,
  toChatProviderError,
  toFunctionResponseContent,
  toGeminiContents,
} from "../src/modules/chat/gemini-llm-client.js";
import { BadGatewayError, ServiceUnavailableError } from "../src/shared/errors/app-error.js";

// Testes de unidade do adapter: só os mapeamentos entre o contrato neutro e o formato da Gemini API.
// Nenhuma chamada de rede é feita.

describe("toGeminiContents", () => {
  it("maps user/assistant history to user/model text contents", () => {
    expect(
      toGeminiContents([
        { role: "user", content: "oi" },
        { role: "assistant", content: "olá" },
        { role: "user", content: "liste" },
      ]),
    ).toEqual([
      { role: "user", parts: [{ text: "oi" }] },
      { role: "model", parts: [{ text: "olá" }] },
      { role: "user", parts: [{ text: "liste" }] },
    ]);
  });
});

describe("parseGeminiResponse", () => {
  it("returns function calls as tool_use and keeps the model content intact (thought signatures)", () => {
    const modelContent = {
      role: "model",
      parts: [
        { functionCall: { id: "c1", name: "search_products", args: { query: "caneta" } }, thoughtSignature: "sig-1" },
        { functionCall: { name: "get_catalog_summary" } },
      ],
    };
    const parsed = parseGeminiResponse({ candidates: [{ content: modelContent, finishReason: FinishReason.STOP }] });

    expect(parsed.response).toEqual({
      text: "",
      stopReason: "tool_use",
      toolCalls: [
        { id: "c1", name: "search_products", args: { query: "caneta" } },
        { name: "get_catalog_summary", args: {} },
      ],
    });
    expect(parsed.modelContent).toBe(modelContent);
  });

  it("joins text parts and ignores thought parts", () => {
    const parsed = parseGeminiResponse({
      candidates: [
        {
          content: { role: "model", parts: [{ text: "pensando...", thought: true }, { text: "Temos " }, { text: "3 itens." }] },
          finishReason: FinishReason.STOP,
        },
      ],
    });
    expect(parsed.response).toEqual({ text: "Temos 3 itens.", toolCalls: [], stopReason: "end" });
  });

  it.each([
    [FinishReason.MAX_TOKENS, "max_tokens"],
    [FinishReason.SAFETY, "blocked"],
    [FinishReason.PROHIBITED_CONTENT, "blocked"],
    [FinishReason.STOP, "end"],
  ])("maps finish reason %s to %s", (finishReason, expected) => {
    const parsed = parseGeminiResponse({
      candidates: [{ content: { role: "model", parts: [{ text: "x" }] }, finishReason }],
    });
    expect(parsed.response.stopReason).toBe(expected);
  });

  it.each([FinishReason.MALFORMED_FUNCTION_CALL, FinishReason.MISSING_THOUGHT_SIGNATURE, FinishReason.TOO_MANY_TOOL_CALLS])(
    "maps %s to provider_error without returning partial text",
    (finishReason) => {
      const parsed = parseGeminiResponse({
        candidates: [{ content: { role: "model", parts: [{ text: "parcial" }] }, finishReason }],
      });
      expect(parsed.response).toEqual({ text: "", toolCalls: [], stopReason: "provider_error" });
      expect(parsed.finishReason).toBe(finishReason);
      expect(parsed.modelContent).toBeUndefined();
    },
  );

  it("treats a function call without a name as provider_error", () => {
    const parsed = parseGeminiResponse({
      candidates: [{ content: { role: "model", parts: [{ functionCall: { args: {} } }] }, finishReason: FinishReason.STOP }],
    });
    expect(parsed.response.stopReason).toBe("provider_error");
  });

  it("handles a candidate without content", () => {
    const parsed = parseGeminiResponse({ candidates: [{ finishReason: FinishReason.STOP }] });
    expect(parsed.response).toEqual({ text: "", toolCalls: [], stopReason: "end" });
    expect(parsed.modelContent).toBeUndefined();
  });

  it("treats a blocked prompt without candidates as blocked", () => {
    const parsed = parseGeminiResponse({ promptFeedback: { blockReason: BlockedReason.SAFETY } });
    expect(parsed.response.stopReason).toBe("blocked");
    expect(parsed.modelContent).toBeUndefined();
  });

  it("fails with a generic error when there is no candidate and no block reason", () => {
    expect(() => parseGeminiResponse({ candidates: [] })).toThrow(BadGatewayError);
  });
});

describe("toFunctionResponseContent", () => {
  it("returns all results in one user content, keeping provider ids when present", () => {
    expect(
      toFunctionResponseContent([
        { call: { id: "c1", name: "search_products", args: {} }, content: '{"totalMatches":0}', isError: false },
        { call: { name: "get_product_details", args: {} }, content: '{"error":"product_not_found"}', isError: true },
      ]),
    ).toEqual({
      role: "user",
      parts: [
        { functionResponse: { id: "c1", name: "search_products", response: { output: '{"totalMatches":0}' } } },
        { functionResponse: { name: "get_product_details", response: { error: '{"error":"product_not_found"}' } } },
      ],
    });
  });
});

describe("toChatProviderError", () => {
  it("maps rate limiting to 503 without provider details", () => {
    const error = toChatProviderError(new ApiError({ message: "quota exceeded for project 123", status: 429 }));
    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect(error.message).not.toContain("project");
  });

  it("maps aborts (deadline or per-call timeout) to a timeout error", () => {
    const abort = new DOMException("This operation was aborted", "AbortError");
    expect(toChatProviderError(abort).message).toBe("Chat assistant timed out");
  });

  it("maps any other failure to a generic 502", () => {
    const error = toChatProviderError(new ApiError({ message: "API key not valid", status: 400 }));
    expect(error).toBeInstanceOf(BadGatewayError);
    expect(error.message).toBe("Chat assistant is unavailable");
  });
});

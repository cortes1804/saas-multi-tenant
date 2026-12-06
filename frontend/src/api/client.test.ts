import { describe, expect, it } from "vitest";
import { ApiError, describeError } from "./client";

describe("describeError", () => {
  it("reports the server as unavailable when the response has no API error body (backend down)", () => {
    expect(describeError(new ApiError(502, "UNKNOWN", "Erro inesperado."))).toBe(
      "O servidor está indisponível no momento. Tente novamente em instantes.",
    );
  });

  it("keeps the assistant message for provider errors returned by the API", () => {
    expect(describeError(new ApiError(502, "UPSTREAM_ERROR", "x"))).toBe(
      "O assistente está indisponível no momento. Tente novamente mais tarde.",
    );
    expect(describeError(new ApiError(503, "SERVICE_UNAVAILABLE", "x"))).toBe(
      "O assistente está indisponível no momento. Tente novamente mais tarde.",
    );
  });

  it("reports a connection failure for non-API errors", () => {
    expect(describeError(new TypeError("Failed to fetch"))).toBe("Não foi possível conectar ao servidor. Tente novamente.");
  });
});

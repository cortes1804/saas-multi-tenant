import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, describeError } from "./client";

const SERVER_UNAVAILABLE = "O servidor está indisponível no momento. Tente novamente em instantes.";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("describeError", () => {
  it("reports the server as unavailable when the response has no API error body (backend down)", () => {
    expect(describeError(new ApiError(502, "UNKNOWN", "Erro inesperado."))).toBe(SERVER_UNAVAILABLE);
  });

  it("keeps the assistant message for provider errors returned by the API", () => {
    expect(describeError(new ApiError(502, "UPSTREAM_ERROR", "x"))).toBe(
      "O assistente está indisponível no momento. Tente novamente mais tarde.",
    );
    expect(describeError(new ApiError(503, "SERVICE_UNAVAILABLE", "x"))).toBe(
      "O assistente está indisponível no momento. Tente novamente mais tarde.",
    );
  });

  it("reports the server as unavailable when a POST fails while fetching the CSRF token (login with the API down)", async () => {
    // O proxy do Vite responde 502 em texto puro quando o backend está parado.
    const fetchMock = vi.fn(async () => new Response("Bad Gateway", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);

    const failure: unknown = await apiRequest("/api/auth/login", "POST", { email: "a@b.com", password: "x" }).catch(
      (error: unknown) => error,
    );

    expect(fetchMock).toHaveBeenCalledWith("/api/auth/csrf-token", expect.anything());
    expect(describeError(failure)).toBe(SERVER_UNAVAILABLE);
  });

  it("reports a connection failure for non-API errors", () => {
    expect(describeError(new TypeError("Failed to fetch"))).toBe("Não foi possível conectar ao servidor. Tente novamente.");
  });
});

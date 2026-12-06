/**
 * Cliente HTTP central. Responsável por:
 * - enviar o cookie de sessão (httpOnly, o JavaScript nunca lê o token);
 * - obter e enviar o token CSRF em requisições que alteram estado;
 * - converter respostas de erro em ApiError.
 */
export interface ValidationIssue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues: ValidationIssue[] = [],
  ) {
    super(message);
  }
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";

let csrfToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

/** Registrado pelo AuthProvider: um 401 em qualquer chamada encerra a sessão na interface. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch("/api/auth/csrf-token", { credentials: "same-origin" });
  // Mesmo tratamento das demais respostas: sem JSON da API (backend parado), o erro fica "UNKNOWN".
  if (!response.ok) throw await toApiError(response);
  const body: { csrfToken: string } = await response.json();
  csrfToken = body.csrfToken;
  return csrfToken;
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body: { error?: { code?: string; message?: string; issues?: ValidationIssue[] } } = await response.json();
    return new ApiError(
      response.status,
      body.error?.code ?? "UNKNOWN",
      body.error?.message ?? "Erro inesperado.",
      body.error?.issues ?? [],
    );
  } catch {
    // Resposta sem JSON (ex.: proxy indisponível): erro genérico com o status HTTP.
    return new ApiError(response.status, "UNKNOWN", "Erro inesperado.");
  }
}

export async function apiRequest<T>(path: string, method: Method = "GET", body?: unknown, retry = true): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = await getCsrfToken();

  const response = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await toApiError(response);
    // Token CSRF expirado/ausente (ex.: cookie apagado): renova uma única vez.
    if (retry && error.code === "CSRF_INVALID") {
      csrfToken = null;
      return apiRequest<T>(path, method, body, false);
    }
    if (response.status === 401) unauthorizedHandler?.();
    throw error;
  }
  if (response.status === 204) return undefined as T;
  // O contrato da resposta é definido pelo nosso backend (DTOs); não há dado de terceiros aqui.
  return (await response.json()) as T;
}

/** Mensagem amigável em português para exibir na interface. */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) return "Não foi possível conectar ao servidor. Tente novamente.";
  // Sem o JSON de erro da API (ex.: o proxy responde 502 porque o backend está parado), a falha é do servidor,
  // não do assistente: os 502/503 com corpo da API vêm apenas do chat.
  if (error.code === "UNKNOWN" && error.status >= 500) {
    return "O servidor está indisponível no momento. Tente novamente em instantes.";
  }
  switch (error.status) {
    case 400:
      return "Dados inválidos. Revise os campos destacados.";
    case 401:
      return "Sua sessão expirou ou as credenciais são inválidas.";
    case 403:
      return "Você não tem permissão para esta ação.";
    case 404:
      return "Registro não encontrado.";
    case 409:
      return "Não foi possível concluir: conflito com um registro existente.";
    case 422:
      return "O assistente não conseguiu concluir a resposta. Tente reformular a pergunta.";
    case 429:
      return "Muitas tentativas. Aguarde alguns instantes e tente novamente.";
    case 502:
    case 503:
      return "O assistente está indisponível no momento. Tente novamente mais tarde.";
    default:
      return "Erro inesperado. Tente novamente.";
  }
}

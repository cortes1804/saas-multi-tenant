import type { ChatMessage } from "./chat.schemas.js";

/**
 * Contrato entre o serviço de chat e o provedor de LLM, independente de SDK.
 * O serviço controla o loop de tool calling e executa as ferramentas; o adapter do provedor
 * (ex.: gemini-llm-client.ts) traduz este contrato para o formato da API e guarda o histórico
 * nativo da conversa (incluindo dados opacos do provedor, como assinaturas de raciocínio).
 */

/** JSON Schema do objeto de argumentos de uma ferramenta. */
export interface ToolParametersSchema {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties: false;
}

export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: ToolParametersSchema;
}

/** Chamada de ferramenta pedida pelo modelo. `args` não é confiável: é validado antes da execução. */
export interface LlmToolCall {
  /** Id atribuído pelo provedor, quando ele fornece um. */
  id?: string;
  name: string;
  args: unknown;
}

export interface LlmToolResult {
  call: LlmToolCall;
  /** Resultado serializado em JSON. */
  content: string;
  isError: boolean;
}

/**
 * - tool_use: o modelo pediu ferramentas (toolCalls não vazio).
 * - end: resposta final.
 * - max_tokens: resposta cortada pelo limite de tokens de saída.
 * - blocked: o provedor bloqueou a entrada ou a saída (filtros de segurança).
 * - provider_error: resposta inutilizável (ex.: chamada de função malformada); vira erro tratado.
 */
export type LlmStopReason = "tool_use" | "end" | "max_tokens" | "blocked" | "provider_error";

export interface LlmResponse {
  text: string;
  toolCalls: LlmToolCall[];
  stopReason: LlmStopReason;
}

export interface LlmConversationParams {
  systemPrompt: string;
  tools: LlmToolDefinition[];
  history: ChatMessage[];
  /** Prazo total da mensagem do chat, compartilhado por todas as chamadas ao provedor. */
  signal: AbortSignal;
}

export interface LlmConversation {
  /** Envia o histórico e devolve a primeira resposta do modelo. */
  begin(): Promise<LlmResponse>;
  /** Devolve ao modelo os resultados das ferramentas pedidas na resposta anterior. */
  continueWithToolResults(results: LlmToolResult[]): Promise<LlmResponse>;
}

/** Permite testar o loop com um cliente falso, sem chamar o provedor. */
export interface LlmClient {
  createConversation(params: LlmConversationParams): LlmConversation;
}

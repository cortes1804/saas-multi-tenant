import type { ChatMessage } from "../src/modules/chat/chat.schemas.js";
import type {
  LlmClient,
  LlmConversation,
  LlmConversationParams,
  LlmResponse,
  LlmToolDefinition,
  LlmToolResult,
} from "../src/modules/chat/llm-client.js";

type Step = () => LlmResponse;

/** O que o serviço enviou ao "provedor" em cada chamada. */
export interface RecordedRequest {
  systemPrompt: string;
  tools: LlmToolDefinition[];
  history: ChatMessage[];
  /** Resultados de ferramenta enviados nesta chamada (vazio na primeira). */
  toolResults: LlmToolResult[];
}

export function toolUse(name: string, args: unknown, id = `call_${name}`): LlmResponse {
  return { text: "", toolCalls: [{ id, name, args }], stopReason: "tool_use" };
}

/** Várias chamadas de ferramenta numa mesma resposta (chamadas paralelas). */
export function toolUses(calls: { name: string; args: unknown }[]): LlmResponse {
  return {
    text: "",
    toolCalls: calls.map((call, index) => ({ id: `call_${index}`, ...call })),
    stopReason: "tool_use",
  };
}

export function finalText(text: string): LlmResponse {
  return { text, toolCalls: [], stopReason: "end" };
}

export function stoppedWith(stopReason: "max_tokens" | "blocked" | "provider_error", text = ""): LlmResponse {
  return { text, toolCalls: [], stopReason };
}

/** Cliente LLM falso: devolve respostas roteirizadas e registra cada chamada recebida. */
export class ScriptedLlmClient implements LlmClient {
  readonly requests: RecordedRequest[] = [];
  constructor(private readonly steps: Step[], private readonly fallback?: Step) {}

  createConversation(params: LlmConversationParams): LlmConversation {
    const call = async (toolResults: LlmToolResult[]): Promise<LlmResponse> => {
      // Cópia profunda: o registro não pode mudar depois da chamada.
      const { systemPrompt, tools, history } = params;
      this.requests.push(structuredClone({ systemPrompt, tools, history, toolResults }));
      const step = this.steps[this.requests.length - 1] ?? this.fallback;
      if (!step) throw new Error("No scripted response left");
      return step();
    };
    return {
      begin: () => call([]),
      continueWithToolResults: (results) => call(results),
    };
  }

  /** Resultados de ferramenta devolvidos ao modelo na chamada de índice n. */
  toolResultsSentIn(requestIndex: number): LlmToolResult[] {
    return this.requests[requestIndex]?.toolResults ?? [];
  }
}

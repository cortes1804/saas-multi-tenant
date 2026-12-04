import type Anthropic from "@anthropic-ai/sdk";
import type { LlmClient } from "../src/modules/chat/llm-client.js";

type Step = (params: Anthropic.MessageCreateParamsNonStreaming) => Anthropic.Message;

// Fixture de teste: os casts abaixo montam respostas mínimas do provedor, cujo tipo completo
// inclui dezenas de campos irrelevantes para o loop de tool calling.
function message(content: Anthropic.ContentBlock[], stopReason: Anthropic.StopReason): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "test-model",
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    stop_details: null,
    container: null,
    usage: {
      input_tokens: 1,
      output_tokens: 1,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      cache_creation: null,
      server_tool_use: null,
      service_tier: null,
      inference_geo: null,
    },
  } as unknown as Anthropic.Message;
}

export function toolUse(name: string, input: unknown, id = `toolu_${name}`): Anthropic.Message {
  return message([{ type: "tool_use", id, name, input } as unknown as Anthropic.ContentBlock], "tool_use");
}

export function finalText(text: string): Anthropic.Message {
  return message([{ type: "text", text, citations: null } as unknown as Anthropic.ContentBlock], "end_turn");
}

/** Cliente LLM falso: devolve respostas roteirizadas e registra cada requisição recebida. */
export class ScriptedLlmClient implements LlmClient {
  readonly requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  constructor(private readonly steps: Step[], private readonly fallback?: Step) {}

  async createMessage(params: Anthropic.MessageCreateParamsNonStreaming, _signal: AbortSignal): Promise<Anthropic.Message> {
    // Copia profunda: o serviço continua mutando o array de mensagens depois da chamada.
    this.requests.push(structuredClone(params));
    const step = this.steps[this.requests.length - 1] ?? this.fallback;
    if (!step) throw new Error("No scripted response left");
    return step(params);
  }

  /** Resultados de ferramenta (tool_result) enviados de volta ao modelo na requisição de índice n. */
  toolResultsSentIn(requestIndex: number): Anthropic.ToolResultBlockParam[] {
    const last = this.requests[requestIndex]?.messages.at(-1);
    if (!last || typeof last.content === "string") return [];
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of last.content) if (block.type === "tool_result") results.push(block);
    return results;
  }
}

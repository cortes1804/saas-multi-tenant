import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { describeError } from "../api/client";
import { chatApi } from "../api/endpoints";
import type { ChatMessage } from "../api/types";
import { ErrorAlert } from "../components/Feedback";

// Espelha os limites do backend (que continua sendo quem valida).
const MAX_HISTORY = 20;
const MAX_LENGTH = 2000;

const TOOL_LABELS: Record<string, string> = {
  search_products: "busca no catálogo",
  get_product_details: "detalhes de produto",
  get_catalog_summary: "resumo do catálogo",
};

interface DisplayMessage extends ChatMessage {
  toolsUsed?: string[];
}

const SUGGESTIONS = ["Quais produtos estão esgotados?", "Qual o produto mais barato?", "Quais categorias temos?"];

/** Mantém as últimas mensagens dentro do limite, garantindo que o histórico comece por "user". */
function trimHistory(messages: ChatMessage[]): ChatMessage[] {
  const recent = messages.slice(-MAX_HISTORY);
  const firstUser = recent.findIndex((message) => message.role === "user");
  return firstUser > 0 ? recent.slice(firstUser) : recent;
}

export function ChatPage() {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    endRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "end" });
  }, [messages, sending]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || sending) return;
    const next: DisplayMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setDraft("");
    setSending(true);
    setError(null);
    try {
      const history = trimHistory(next.map(({ role, content: messageContent }) => ({ role, content: messageContent })));
      const answer = await chatApi.send(history);
      setMessages([...next, { role: "assistant", content: answer.reply, toolsUsed: answer.toolsUsed }]);
    } catch (caught) {
      setError(describeError(caught));
      // Remove a pergunta sem resposta para não quebrar a alternância user/assistant.
      setMessages(messages);
      setDraft(content);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send(draft);
    }
  }

  return (
    <section className="chat" aria-labelledby="chat-title">
      <div className="page-header">
        <h1 id="chat-title">Assistente do catálogo</h1>
        {messages.length > 0 && (
          <button type="button" className="button button-ghost" onClick={() => setMessages([])} disabled={sending}>
            Nova conversa
          </button>
        )}
      </div>
      <p className="muted">O assistente consulta apenas os produtos da sua empresa, somente para leitura.</p>

      <div className="chat-log card" role="log" aria-live="polite" aria-busy={sending}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>Experimente perguntar:</p>
            <div className="suggestions">
              {SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" className="button button-small" onClick={() => void send(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`bubble bubble-${message.role}`}>
            <span className="visually-hidden">{message.role === "user" ? "Você disse:" : "Assistente respondeu:"}</span>
            <p>{message.content}</p>
            {message.toolsUsed && message.toolsUsed.length > 0 && (
              <small className="tools-used">
                Consultou: {[...new Set(message.toolsUsed)].map((tool) => TOOL_LABELS[tool] ?? tool).join(", ")}
              </small>
            )}
          </div>
        ))}
        {sending && (
          <div className="bubble bubble-assistant bubble-typing" role="status">
            Consultando o catálogo…
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && <ErrorAlert>{error}</ErrorAlert>}

      <form className="chat-form" onSubmit={handleSubmit}>
        <label htmlFor="chat-input" className="visually-hidden">Mensagem para o assistente</label>
        <textarea
          id="chat-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={MAX_LENGTH}
          rows={2}
          placeholder="Pergunte sobre produtos, preços ou estoque… (Enter envia, Shift+Enter quebra linha)"
          disabled={sending}
        />
        <button type="submit" className="button button-primary" disabled={sending || !draft.trim()}>
          Enviar
        </button>
      </form>
    </section>
  );
}

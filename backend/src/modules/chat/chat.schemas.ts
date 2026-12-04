import { z } from "zod";
import { limits } from "../../config/limits.js";

const { chat } = limits;

/**
 * Histórico enviado pelo cliente NÃO é confiável: só aceitamos mensagens user/assistant
 * com conteúdo textual simples. role "system", blocos de ferramenta (arrays/objetos em content)
 * e campos desconhecidos são rejeitados com 400.
 */
const chatMessageSchema = z.strictObject({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(chat.maxMessageLength),
});

export const chatBodySchema = z
  .strictObject({
    messages: z.array(chatMessageSchema).min(1).max(chat.maxHistoryMessages),
  })
  .refine((body) => body.messages[0]?.role === "user", { message: "Conversation must start with a user message" })
  .refine((body) => body.messages.at(-1)?.role === "user", { message: "Last message must be from the user" });

export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type ChatInput = z.infer<typeof chatBodySchema>;

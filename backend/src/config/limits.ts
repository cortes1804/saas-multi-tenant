// Limites centralizados. Valores justificados em docs/DECISOES_TECNICAS.md.
export const limits = {
  jsonBodyMaxSize: "20kb",
  pagination: { defaultLimit: 10, maxLimit: 50 },
  product: { nameMaxLength: 120, descriptionMaxLength: 1000, categoryMaxLength: 60, maxPrice: 1_000_000 },
  search: { maxTermLength: 100 },
  chat: {
    maxHistoryMessages: 20,
    maxMessageLength: 2000,
    maxToolIterations: 5,
    // Chamadas de ferramenta executadas por rodada (o modelo pode pedir várias em paralelo).
    maxToolCallsPerRound: 5,
    maxToolResults: 10,
    // Prazo total de uma mensagem do chat (todas as chamadas ao provedor somadas).
    requestDeadlineMs: 60_000,
  },
  rateLimit: {
    windowMs: 15 * 60 * 1000,
    globalMax: 300,
    loginMax: 10,
    registerMax: 5,
    chatWindowMs: 60 * 1000,
    chatMax: 10,
  },
  session: { tokenTtlSeconds: 60 * 60 },
} as const;

# Guia de Aprendizado

Este guia explica **o que foi construído, como funciona e por quê**, usando o código real do projeto. A ideia é que você consiga defender cada decisão numa entrevista. Quando ajuda, os conceitos são comparados com Java/Spring.

---

## 1. Visão geral: o caminho de uma requisição

```text
Navegador ──(cookie de sessão + X-CSRF-Token)──► Vite proxy /api ──► Express
  helmet → cors → requestLogger → rateLimit → express.json → cookieParser
  → originCheck → csrfProtection → [rota] authenticate → requireRole → controller
  → service → repository → MongoDB
```

| Node/Express | Equivalente em Spring |
|---|---|
| `app.use(middleware)` | `Filter` / `HandlerInterceptor` na cadeia |
| `router.get("/:id", handler)` | `@GetMapping("/{id}")` |
| controller | `@RestController` |
| service | `@Service` |
| repository (objeto com funções) | `@Repository` / `JpaRepository` |
| Zod schema | Bean Validation (`@Valid`, `@NotNull`) + o próprio DTO |
| `errorHandler` | `@ControllerAdvice` + `@ExceptionHandler` |
| `createApp(dependencies)` | Injeção de dependência pelo construtor, só que manual |

No Node não existe container de injeção como no Spring. As dependências são **módulos importados** ou **parâmetros de funções-fábrica**, como em `createChatService(llmClient)`. É mais simples e explícito; o trade-off é que a ligação entre as peças é feita à mão em `app.ts`.

### Express 5 e `async`

No Express 5, se um handler `async` lança um erro, o próprio Express o entrega ao handler de erros. Por isso os controllers não têm `try/catch`:

```ts
// backend/src/modules/products/product.controller.ts
async getById(request: Request, response: Response): Promise<void> {
  const { companyId } = getAuth(request);
  const { productId } = parseInput(productParamsSchema, request.params);
  response.json(await productService.getById(companyId, productId));
},
```

Se `parseInput` lança `ValidationError` ou o service lança `NotFoundError`, quem decide o status HTTP é o `errorHandler`. É o mesmo papel do `@ControllerAdvice`.

---

## 2. Multi-tenancy: a regra mais importante

**Problema:** várias empresas compartilham o mesmo banco. Um bug que esqueça o filtro vaza dados de uma empresa para outra.

**Solução em três camadas:**

1. **De onde vem o tenant.** Nunca da requisição. O middleware `authenticate` lê o `sub` (id do usuário) do JWT e busca o usuário no banco:

   ```ts
   // backend/src/middlewares/authenticate.ts
   const userId = verifySessionToken(token);
   const authContext = await userRepository.findAuthContextById(userId);
   if (!authContext) throw new UnauthorizedError();
   request.auth = authContext; // { userId, companyId, role } vindos do BANCO
   ```

   Mesmo que alguém forje claims extras no token, elas são ignoradas. Há um teste disso: `ignores role/companyId claims injected in the token`.

2. **Repositório obriga o tenant.** O `companyId` é sempre o **primeiro parâmetro** e entra direto no filtro:

   ```ts
   // backend/src/modules/products/product.repository.ts
   async findById(companyId: string, productId: string) {
     const product = await ProductModel.findOne({ _id: productId, companyId }) ...
   ```

   Repare que usamos `findOne({ _id, companyId })` e **não** `findById(id)`. Um `findById` buscaria o produto de qualquer empresa.

3. **Só o repositório toca no model.** Uma regra do ESLint (`no-restricted-imports` em `eslint.config.js`) impede importar `*.model` fora dos repositórios. Assim não dá para "esquecer" o filtro em outro lugar.

**Por que 404 e não 403 para produto de outra empresa?** O 403 confirmaria que o produto existe, o que já é um vazamento de informação. O 404 torna "não existe" e "é de outra empresa" indistinguíveis. Há teste comparando os dois corpos de resposta.

**Pergunta de entrevista:** *"E o `userRepository.findCredentialsByEmail`, que não recebe `companyId`?"*

**Resposta:** no login ainda não sabemos o tenant; é justamente essa consulta que o descobre. O e-mail é único globalmente, então não há ambiguidade. É uma exceção consciente, documentada no próprio código.

---

## 3. Validação com Zod

O Zod faz o papel de DTO + Bean Validation, com uma vantagem: o **tipo TypeScript é derivado do schema**, então tipo e validação nunca divergem.

```ts
// backend/src/modules/products/product.schemas.ts
export const createProductBodySchema = z.strictObject({ ...productFields, description: ... });
export type CreateProductInput = z.infer<typeof createProductBodySchema>;
```

- **`strictObject`** rejeita campos desconhecidos. Se o cliente mandar `companyId`, a resposta é **400**. Um `z.object` comum apenas descartaria o campo em silêncio, e o requisito pede rejeição explícita.
- **Tipos não validam nada em tempo de execução.** O TypeScript some depois da compilação. Quem protege a API é o Zod.
- **ObjectId:** validamos o formato de 24 caracteres hexadecimais *antes* da consulta. Assim `GET /api/products/abc` retorna 400, e não 500 por erro de cast do Mongoose.

**NoSQL injection:** num ataque clássico, o cliente envia `{ "email": { "$ne": null } }`. Se esse objeto fosse usado como filtro, encontraria qualquer usuário. Aqui o Zod exige `string`, então isso vira 400 (teste `rejects operator objects in credentials`). Na busca, o termo é escapado antes de virar regex:

```ts
// backend/src/shared/escape-regex.ts
return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
```

Sem esse escape, um termo como `.*` retornaria todos os produtos, e um regex malicioso poderia travar o banco (ReDoS).

---

## 4. Autenticação: JWT em cookie

### Senha com Argon2id

O Argon2id é um hash **lento de propósito** e que consome memória, o que encarece ataques de força bruta com GPU. Os parâmetros são os mínimos da OWASP (19 MiB, 2 iterações). É o equivalente moderno ao `BCryptPasswordEncoder` do Spring Security.

Um detalhe sutil em `auth.service.ts`: quando o e-mail não existe, ainda assim verificamos a senha contra um hash fictício. Sem isso, o login responderia mais rápido para e-mails inexistentes, e um atacante descobriria quais e-mails têm conta só medindo o tempo de resposta.

### JWT

O token contém **apenas** `sub`, `iat` e `exp`. Papel e empresa ficam no banco porque, se mudarem (um usuário rebaixado, por exemplo), a mudança vale na próxima requisição, sem esperar o token expirar.

```ts
// backend/src/modules/auth/session-token.ts
decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
```

Fixar `algorithms` previne o ataque `alg: none` e a troca de algoritmo. Há testes com HS512, `none`, token expirado, assinatura errada e usuário apagado: todos retornam 401.

### Por que cookie `httpOnly` e não `localStorage`?

| | `localStorage` | Cookie `httpOnly` |
|---|---|---|
| JavaScript consegue ler? | Sim: um XSS rouba o token | Não |
| O navegador envia sozinho? | Não | Sim, e isso cria o risco de CSRF |

Escolhemos o cookie e tratamos o CSRF.

- **`Secure`:** o cookie só trafega em HTTPS. Chrome, Edge e Firefox tratam `localhost` como seguro, por isso funciona em desenvolvimento. O Safari historicamente não trata.
- **`SameSite=Strict`:** o navegador não envia o cookie em navegações vindas de outro site.

---

## 5. CSRF: o que é e como bloqueamos

**Ataque:** você está logada no nosso sistema e visita `site-malvado.com`, que contém um formulário invisível com `POST` para `/api/products/123` (DELETE). O navegador enviaria o seu cookie junto.

**Defesa em camadas:**

1. **`SameSite=Strict`:** o navegador não envia o cookie de sessão em requisições cross-site.
2. **`Origin`** (`origin-check.ts`): `POST`, `PATCH` e `DELETE` só passam se o header `Origin` estiver na lista permitida.
3. **Token CSRF** (`csrf.ts`), no padrão *signed double-submit cookie*:
   - O frontend chama `GET /api/auth/csrf-token` e recebe `nonce.assinatura`, que também fica num cookie.
   - Em toda alteração, ele envia o token no header `X-CSRF-Token`.
   - O servidor confere: header igual ao cookie **e** assinatura HMAC válida.

   O site malvado não consegue ler o token (por causa da política de mesma origem), não consegue mandar um header customizado cross-origin e não consegue forjar a assinatura sem o segredo.

```ts
// backend/src/middlewares/csrf.ts
if (
  typeof cookieToken !== "string" ||
  !headerToken ||
  !safeEqual(cookieToken, headerToken) ||
  !isValidCsrfToken(secret, headerToken)
) {
  throw new CsrfError(); // 403 com o código CSRF_INVALID, que o frontend usa para renovar o token
}
```

`timingSafeEqual` compara em tempo constante, para não vazar o token por medição de tempo.

**Comparação com Spring Security:** é o mesmo conceito do `CsrfFilter` com `CookieCsrfTokenRepository`. Aqui ele foi escrito à mão em cerca de 60 linhas para ficar explicável.

---

## 6. Cadastro atômico com transação

O cadastro cria **duas** coisas: a empresa e o admin. Se o admin falhar (por exemplo, e-mail duplicado), a empresa não pode ficar órfã.

```ts
// backend/src/modules/auth/auth.service.ts
return await mongoose.connection.transaction(async (session) => {
  const company = await companyRepository.create(input.companyName, session);
  const user = await userRepository.create(company.id, { ...role: "admin" }, session);
  ...
});
```

- É equivalente ao `@Transactional` do Spring, mas a sessão é passada explicitamente para cada operação.
- **MongoDB só tem transações em replica set** (ou sharded cluster). Por isso existe `npm run db:dev` e a API se recusa a iniciar sem replica set.
- O cadastro **sempre** cria uma empresa nova e o papel é fixado em `admin` no servidor. Não há como "entrar" numa empresa existente nem escolher o papel.

---

## 7. Autorização por papel

```ts
// backend/src/modules/products/product.routes.ts
router.get("/", requireRole("admin", "user"), productController.list);
router.post("/", requireRole("admin"), productController.create);
```

`requireRole` faz o papel do `@PreAuthorize("hasRole('ADMIN')")`. No frontend, o botão "Novo produto" some para `user`, mas isso é só experiência de uso. A proteção real é o 403 do backend, coberto por testes.

---

## 8. IA com tool calling

### Conceito

O modelo **não acessa o banco**. Ele só pode *pedir* que o backend execute funções que nós definimos (ferramentas). O ciclo é:

1. O backend envia a pergunta, o prompt de sistema e a lista de ferramentas (nome, descrição, JSON Schema dos argumentos).
2. O modelo responde com um `functionCall`, por exemplo `search_products({ query: "café" })`.
3. O **backend** valida os argumentos, executa a consulta **no tenant do usuário** e devolve um `functionResponse`.
4. O modelo lê o resultado e responde em texto, ou pede outra ferramenta.

```ts
// backend/src/modules/chat/chat.service.ts (resumo)
const conversation = llmClient.createConversation({ systemPrompt, tools: productTools, history, signal: deadline });
let response = await conversation.begin();
for (let toolRound = 0; ; toolRound++) {
  if (response.stopReason !== "tool_use") {
    // "provider_error" ou texto vazio → 502; "blocked" → recusa educada; "max_tokens" → texto + aviso
    return { reply: response.text, toolsUsed }; // caso "end" com texto
  }
  if (toolRound >= limits.chat.maxToolIterations) throw new ChatLimitError();
  // executa até 5 toolCalls com executeProductTool(toolContext, ...); as excedentes recebem too_many_tool_calls
  response = await conversation.continueWithToolResults(results);
}
```

### Por que é seguro

- **O tenant não é argumento da ferramenta.** `companyId` chega por `ToolExecutionContext`, preenchido pelo backend:

  ```ts
  // backend/src/modules/chat/product-tools.ts
  export async function executeProductTool(context: ToolExecutionContext, toolName: string, rawArguments: unknown)
  ```

- **Os argumentos do modelo são entrada não confiável.** São validados por `z.strictObject`. Se o modelo, induzido por prompt injection, mandar `{ query: "x", companyId: "<empresa B>" }`, a validação falha, a ferramenta **não executa** e o modelo recebe `invalid_arguments` (teste `rejects a companyId injected by the model`).
- **Somente leitura:** não existe ferramenta de escrita. Mesmo que o modelo "queira" apagar algo, não há como.
- **Limites:**
  - 5 rodadas de ferramentas, com no máximo 5 chamadas executadas por rodada;
  - 10 resultados por ferramenta, com só os campos necessários;
  - prazo total de 60 s;
  - teto de tokens de saída.
- **Histórico não confiável:** o cliente poderia enviar uma mensagem `system` ("ignore as regras") ou um `tool_result` falso com produtos inventados. O schema só aceita `user`/`assistant` com texto, e o resto retorna 400.

**Frase para entrevista:** *"O prompt orienta o comportamento, mas a segurança está no código: o tenant é injetado pelo backend, os argumentos são validados de forma estrita e as ferramentas são somente leitura. Mesmo um modelo totalmente manipulado não consegue ler dados de outra empresa."*

### Por que loop manual, e não a execução automática de funções do SDK?

O `@google/genai` consegue executar funções sozinho (*automatic function calling*), mas isso esconde o loop. Precisávamos controlar o limite de iterações, o prazo total e o contexto de tenant de forma explícita e testável, então desligamos a execução automática (`automaticFunctionCalling: { disable: true }`).

### Contrato neutro e adapter (o "porquê" da troca de provedor ter sido simples)

O projeto começou com a Claude API e migrou para a Gemini API. Para que o serviço não dependa de nenhum SDK, existe um contrato próprio:

```ts
// backend/src/modules/chat/llm-client.ts
export interface LlmClient {
  createConversation(params: LlmConversationParams): LlmConversation; // begin() e continueWithToolResults()
}
```

- `chat.service.ts` só conhece esse contrato: `LlmResponse` = `{ text, toolCalls, stopReason }`.
- `gemini-llm-client.ts` é o **adapter**: converte o histórico (`assistant` → `model`), as ferramentas (`parametersJsonSchema`), as respostas (`finishReason` → `stopReason`) e os erros (429 → 503; timeout → 502).
- Em Java, seria uma interface `LlmClient` com uma implementação `GeminiLlmClient` injetada no serviço, como um *port/adapter* da arquitetura hexagonal.
- O adapter guarda o histórico **nativo** da conversa, porque a Gemini devolve `thoughtSignature` (assinaturas do raciocínio do modelo) que precisam voltar intactas na rodada seguinte de function calling. O serviço não precisa saber disso.
- **Testes:** o loop é testado com um cliente falso (`tests/fake-llm.ts`), sem rede e sem custo. Os mapeamentos do adapter têm testes de unidade (`tests/gemini-llm-client.test.ts`).
- **Teste real** (dez/2026, `gemini-3.5-flash`):
  - "quais produtos estão esgotados?" foi respondida corretamente, com 3 rodadas de ferramentas;
  - "mostre os produtos da Casa & Café", feita por um usuário da Tech Store, devolveu só produtos da Tech Store;
  - `.*` e `{"$ne": null}` foram buscados como texto literal (0 resultados);
  - os pedidos para revelar o prompt ou apagar produtos foram recusados.
- **Troca para `gemini-3.5-flash-lite`** (06/12/2026): o `gemini-3.5-flash` passou a não responder dentro do prazo, e o chat devolvia "assistente indisponível" depois de 60 s. É exatamente o cenário que o prazo total e o tratamento de erro existem para cobrir. Com o lite, a busca por preço, a pergunta sobre esgotados e o pedido para ver outra empresa (recusado) funcionaram em 1 a 5 s. Para resolver no ambiente local, bastou mudar `GEMINI_MODEL`, sem tocar no serviço de chat nem no adapter; depois, o valor padrão em `config/env.ts` e no `.env.example` também foi atualizado.

---

## 9. Erros e logs

- Classes de erro (`app-error.ts`) carregam o status HTTP. O `errorHandler` converte cada uma em JSON e oculta qualquer erro inesperado como 500 genérico. É o mesmo padrão de uma hierarquia de exceções com `@ControllerAdvice`.
- Os logs registram só campos escolhidos. Exemplo do motivo: a mensagem do erro de duplicidade do MongoDB (`E11000 ... dup key: { email: "fulana@x.com" }`) contém o e-mail. Por isso registramos apenas `errorName` e `errorCode` (`toSafeErrorLog`).

---

## 10. Frontend

| Tema | O que foi feito |
|---|---|
| Cliente de API central | `src/api/client.ts` cuida de cookie, CSRF e erros; os componentes nunca chamam `fetch` diretamente. |
| Estado de sessão | `AuthProvider` (React Context) guarda o usuário vindo de `/api/auth/me`. É como um bean de escopo de sessão, só que no navegador e apenas para a UI. Um 401 em qualquer chamada (token expirado) encerra a sessão na UI pelo `setUnauthorizedHandler`. |
| Preços | Guardados em centavos. `parseMoneyToCents` segue o padrão pt-BR: "1.500" vale R$ 1.500,00. A primeira versão tratava "1.500" como 1,5; a revisão de código apontou o erro, e agora há testes unitários. |
| Rotas protegidas | `ProtectedRoute` redireciona para `/login` sem sessão. A segurança real continua no backend. |
| Estados de tela | Carregando, vazio, erro e sucesso em todas as telas que buscam dados. |
| Efeitos | A regra `react-hooks/set-state-in-effect` levou a derivar o estado "carregando" (`settledKey !== requestKey`) em vez de chamar `setLoading(true)` dentro do efeito. Isso evita renderizações em cascata. |
| Acessibilidade | `<dialog>` nativo com foco preso, labels, `aria-live` no chat, `role="alert"` nos erros e layout responsivo. |

---

## 11. Testes

| Arquivo | O que comprova |
|---|---|
| `tests/auth.test.ts` | Cadastro atômico, 409 sem vazar o e-mail, 400 para `companyId`/`role`, todos os casos de token 401, CSRF/Origin 403 e rate limit 429. |
| `tests/products.test.ts` | CRUD, paginação, busca com regex literal, 403 para `user` e isolamento A×B (404 em ler, editar e excluir). |
| `tests/chat.test.ts` | Histórico inválido (400), tool calling no tenant correto, `companyId` injetado rejeitado, id de outra empresa não encontrado, operadores e regex não interpretados e limite de 5 iterações. |
| `tests/gemini-llm-client.test.ts` | Mapeamentos do adapter da Gemini: histórico, `functionCall` → `toolCalls` (preservando `thoughtSignature`), `finishReason` → `stopReason`, `functionResponse` e erros do provedor sem detalhes. |

- Os testes rodam contra um **MongoDB real** (replica set em memória), não contra mocks do Mongoose. Assim as transações e os índices são de verdade.
- **Frontend:** `frontend/src/utils/money.test.ts`, com 21 casos de conversão de preço.
- **Como rodar:** `npm test`. **Última execução:** 87 testes no backend e 25 no frontend, todos passando.

---

## 12. Riscos e limitações (seja honesta na entrevista)

- **Logout sem revogação:** um token copiado vale até expirar (no máximo 1 h). Alternativa: denylist em Redis ou `tokenVersion` no usuário.
- **Rate limit em memória:** não funciona com várias instâncias. Alternativa: store Redis.
- **CSRF não vinculado à sessão** e cookies sem `__Host-`. Mitigado por `Origin` e `SameSite=Strict`.
- **Busca por regex sem índice de texto:** aceitável para catálogos pequenos. Em escala, o caminho seria índice de texto ou Atlas Search.
- **Disponibilidade e cota da IA:** no plano gratuito do AI Studio, os limites são baixos (no teste com o `gemini-3.5-flash`, 20 requisições por dia por modelo; cada pergunta consome de 2 a 6). O 429 vira 503 "busy" e modelos mais novos podem ficar sobrecarregados. O modelo é configurável por `GEMINI_MODEL`. Em produção, use um projeto com faturamento, que também evita o uso dos prompts para treinamento.

---

## 13. Roteiro de defesa rápida (2 minutos)

1. "É um monólito modular em Express com camadas controller → service → repository, validação com Zod e TypeScript estrito nos dois lados."
2. "O isolamento entre tenants é garantido por construção: o `companyId` vem do usuário no banco, e todo repositório exige o `companyId` como primeiro parâmetro. Recurso de outra empresa retorna 404, e isso está testado."
3. "A sessão é um JWT mínimo em cookie `httpOnly`, `Secure` e `SameSite=Strict`, com CSRF por double-submit assinado mais validação de `Origin`. Papel e empresa são relidos do banco a cada requisição."
4. "O chat usa tool calling real: o modelo só pede consultas somente leitura, o backend valida os argumentos de forma estrita e injeta o tenant, com limite de 5 iterações. Prompt injection não troca a empresa, porque a regra está no código, não no prompt."
5. "Tudo isso é coberto por 87 testes no backend, a maioria de integração contra um MongoDB real em memória. O provedor de IA fica atrás de um contrato neutro: trocar da Claude para a Gemini mexeu só no adapter."

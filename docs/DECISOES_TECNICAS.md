# Decisões Técnicas

Registro das escolhas do projeto, das alternativas consideradas e dos trade-offs. As versões foram verificadas no npm em 04/12/2026.

## 1. Dependências

### Backend

| Pacote | Versão | Motivo |
|---|---|---|
| express | 5.3.0 | Framework exigido. A versão 5 encaminha automaticamente erros de handlers `async` ao handler central. |
| mongoose | 9.13.2 | ODM exigido. Oferece schemas com validação, índices e `connection.transaction()` com retry. |
| zod | 4.6.7 | Validação em tempo de execução com tipos inferidos. `z.strictObject` **rejeita** campos desconhecidos. |
| jsonwebtoken | 9.0.3 | Biblioteca JWT madura. A lista `algorithms` restringe o algoritmo aceito. |
| argon2 | 0.45.2 | Argon2id, primeira recomendação da OWASP para senhas. Usa binários pré-compilados (N-API). |
| helmet | 8.3.0 | Cabeçalhos de segurança (CSP, HSTS, nosniff etc.). |
| cors | 2.8.6 | CORS com lista explícita de origens e `credentials: true`. |
| express-rate-limit | 8.7.5 | Rate limiting por rota, com store em memória. |
| cookie-parser | 1.4.7 | Leitura dos cookies de sessão e CSRF. |
| @google/genai | 3.7.0 | SDK oficial da Gemini API (Google AI Studio): function calling, `abortSignal`, timeout por tentativa, retries configuráveis e `ApiError` com status HTTP. Exige Node ≥ 22. |
| pino | 10.4.0 | Logs estruturados em JSON com `redact`. |

Dependências de desenvolvimento:

| Pacote | Versão | Observação |
|---|---|---|
| typescript | **6.0.3** | Não usamos a 7.0.2 porque o `typescript-eslint` 8.74 só suporta `<6.1`. |
| tsx | 4.23.15 | Execução em desenvolvimento. |
| vitest | 5.1.2 | Testes. |
| supertest | 7.3.2 | Requisições HTTP nos testes. |
| mongodb-memory-server | 11.4.0 | Replica set em memória para testes e `npm run db:dev`. |
| eslint / typescript-eslint | 10.16.0 / 8.74.0 | Lint, com `defineConfig` do ESLint (o `tseslint.config` foi depreciado). |

### Frontend

| Pacote | Versão | Motivo |
|---|---|---|
| react / react-dom | 19.3.1 | Exigido pelo desafio. |
| react-router | 8.5.3 | Rotas declarativas (`BrowserRouter` e `Routes`) e rotas protegidas. |
| vite / @vitejs/plugin-react | 8.4.1 / 6.3.1 | Build e dev server. O proxy `/api` mantém frontend e API na mesma origem. |
| eslint-plugin-react-hooks | 7.1.1 | Regras dos hooks, incluindo `set-state-in-effect`. |

**Alternativas descartadas:**

| Escolha | Alternativa | Por que não |
|---|---|---|
| CSS próprio | Biblioteca de UI | Mais uma dependência para uma interface pequena. |
| `fetch` nativo | axios | Não acrescenta nada aqui. |
| `--env-file` do Node | dotenv | O Node faz isso nativamente. |
| CSRF implementado à mão (~60 linhas) | `csrf-csrf` | O mecanismo fica visível e explicável. |

## 2. Arquitetura

```text
Request → helmet/cors/rate-limit/json → Origin → CSRF → autenticação → papel → controller → service → repository → MongoDB
```

- **Controllers** coordenam o HTTP: validam a entrada com `parseInput(schema, ...)` e chamam o service.
- **Services** concentram as regras de negócio e não conhecem o Express.
- **Repositórios** são específicos por entidade e são os únicos que importam os models. Uma regra `no-restricted-imports` do ESLint garante isso.
- **Validação nos controllers em vez de middleware:** `parseInput` devolve o dado já tipado. Isso evita reatribuir `req.query`, que no Express 5 é somente leitura, e evita guardar dados em `res.locals`, que é tipado como `any`.
- **Injeção de dependência apenas onde há benefício concreto:** `createApp({ llmClient, rateLimitConfig })` permite testar o chat sem rede e os fluxos sem esbarrar no rate limit.

## 3. Multi-tenancy

- A empresa é a raiz do tenant: o `_id` da `Company` é o `companyId`.
- O `companyId` é obtido assim: cookie → JWT (`sub`) → `userRepository.findAuthContextById` → `{ userId, companyId, role }` vindos do banco. O cliente, o token e o modelo de IA nunca o fornecem.
- Todo método de `productRepository` recebe `companyId` como primeiro parâmetro e filtra `{ _id, companyId }`, inclusive em `countDocuments` e `aggregate`. No `aggregate`, o `companyId` é convertido manualmente em `ObjectId`, porque o aggregate não aplica o cast do schema.
- **Exceções conscientes** no `userRepository`: `findCredentialsByEmail` (login) e `findAuthContextById` (resolução da sessão) acontecem *antes* de o tenant ser conhecido, pois são elas que o descobrem. O e-mail é único globalmente e o `sub` vem de um token assinado.
- Recurso inexistente ou de outro tenant retorna o mesmo 404, com o mesmo corpo.
- Índices: `products {companyId, createdAt}` e `{companyId, category, priceInCents}`; `users {email}` único.
- `companyId` no model de produto é `immutable` e os schemas usam `strict: "throw"`, como segunda barreira contra mass assignment.

## 4. Autenticação e sessão

| Item | Decisão |
|---|---|
| Hash de senha | **Argon2id**, `memoryCost` 19 456 KiB (19 MiB), `timeCost` 2, `parallelism` 1: os parâmetros mínimos recomendados pela OWASP. Senha limitada a 128 caracteres para evitar custo abusivo. |
| Enumeração de contas | Login com e-mail inexistente também executa `argon2.verify` sobre um hash fictício e retorna a mesma mensagem 401. |
| JWT | HS256, claims `sub`, `iat` e `exp`, validade de 1 h, sem refresh token. `jwt.verify` com `algorithms: ["HS256"]` recusa HS512 e `none`. O payload é validado com Zod. |
| Cookie | `session`: `httpOnly`, `Secure`, `SameSite=Strict`, `path=/`, `maxAge` de 1 h. O token nunca aparece no corpo da resposta. |
| Sessão por requisição | O usuário é buscado no banco a cada requisição; se não existir, retorna 401. |
| Login | Retorna 204; o frontend chama `/api/auth/me` em seguida. |
| Cadastro | `mongoose.connection.transaction()` cria `Company` e `User(admin)`. Se o e-mail já existir (erro 11000), a transação desfaz a empresa e a API responde 409 genérico. Por isso o MongoDB precisa estar em replica set. |

**Por que JWT em cookie e não sessão no servidor?** O desafio pede JWT. Guardá-lo num cookie `httpOnly` impede a leitura por JavaScript, o que protege contra roubo via XSS. Em troca, o cookie é enviado automaticamente pelo navegador, e isso cria a necessidade de proteção CSRF.

**Limitação:** o logout apenas apaga o cookie. Um token copiado continua válido até expirar (no máximo 1 h). A revogação exigiria uma denylist ou uma versão de sessão no usuário, ou seja, estado no servidor, o que não foi pedido.

## 5. CSRF

Técnica: **signed double-submit cookie** (OWASP).

1. `GET /api/auth/csrf-token` gera um nonce aleatório de 32 bytes e o token `nonce.HMAC-SHA256(CSRF_SECRET, nonce)`.
2. O token é gravado num cookie `httpOnly` (`csrf_token`) e também devolvido no corpo da resposta.
3. Em `POST`, `PATCH` e `DELETE`, o header `X-CSRF-Token` precisa ser igual ao cookie (comparação em tempo constante) e ter assinatura válida. Se não for, a API responde 403 com o código `CSRF_INVALID`, e o frontend renova o token uma vez com base nesse código.

Um site atacante não consegue ler a resposta, por causa da política de mesma origem e do CORS restrito, nem enviar um header customizado cross-origin. Também não consegue forjar um token sem o segredo. Há duas camadas adicionais: validação do header `Origin` contra `ALLOWED_ORIGINS` e `SameSite=Strict` no cookie de sessão.

**Trade-offs registrados:**

- O token não está vinculado à sessão. Precisa funcionar antes do login, pois protege também contra login CSRF.
- Os cookies não usam o prefixo `__Host-`, que impediria cookie tossing a partir de subdomínios. Ele é recomendado em produção sob HTTPS, mas foi evitado em `http://localhost`.

## 6. Segurança HTTP e entrada

- Helmet habilitado e `x-powered-by` desabilitado.
- CORS com origens de `ALLOWED_ORIGINS`, `credentials: true` e métodos e headers explícitos.
- `trust proxy` vem de `TRUST_PROXY_HOPS`, com padrão 0 (conexão direta). Nunca é `true`, porque isso permitiria falsificar o IP via `X-Forwarded-For` e burlar o rate limiting. Atrás de um único proxy reverso, use 1.
- Body JSON limitado a **20 kb**.
- `strictObject` em body, params e query. ObjectId validado por regex de 24 hexadecimais: `mongoose.isValidObjectId` aceitaria qualquer string de 12 caracteres.
- **NoSQL injection:** filtros são montados no repositório apenas com primitivos já validados. O parser de query do Express 5 (modo `simple`) não cria objetos aninhados, e `?search[$ne]=x` vira uma chave desconhecida, rejeitada com 400.
- `$set` recebe somente campos do schema de atualização.
- Busca limitada a 100 caracteres e escapada antes do `$regex`.
- Respostas montadas por DTOs explícitos, que nunca incluem `passwordHash` ou `__v`. Produtos não expõem `companyId`; a sessão expõe apenas id e nome da própria empresa.

## 7. Limites (`backend/src/config/limits.ts`)

| Limite | Valor |
|---|---|
| Body JSON | 20 kb |
| Paginação | padrão 10, máximo 50 |
| Rate limit global | 300 requisições / 15 min / IP |
| Rate limit de login | 10 / 15 min |
| Rate limit de cadastro | 5 / 15 min |
| Rate limit do chat | 10 / min |
| Histórico do chat | até 20 mensagens de até 2000 caracteres |
| Iterações de tool calling | **5** por mensagem |
| Chamadas de ferramenta executadas por rodada | 5 |
| Resultados por ferramenta | 10 (produtos em `search_products`, categorias em `get_catalog_summary`, que indica `truncated` quando há mais) |
| Prazo total de uma mensagem do chat | 60 s |
| Timeout por chamada ao provedor | `LLM_TIMEOUT_MS` = 30 000 por tentativa, com até 2 tentativas (`retryOptions.attempts`), sempre dentro do prazo total |
| Tokens de saída | `LLM_MAX_OUTPUT_TOKENS` = 4096 |

## 8. Integração com IA

- **Provedor:** Gemini API (Google AI Studio), pelo SDK oficial `@google/genai`. A chave fica em `GEMINI_API_KEY`, somente no backend, e nunca é registrada em log. O modelo vem de `GEMINI_MODEL`, com padrão `gemini-3.5-flash-lite` e `thinkingLevel: LOW`, adequado a perguntas curtas de catálogo.
  - **Por que trocamos da Anthropic:** decisão da desenvolvedora de usar a Gemini API do Google AI Studio.
  - **Por que `gemini-3.5-flash-lite`:** o padrão era `gemini-3.5-flash`, que no primeiro teste real (dez/2026) respondeu em cerca de 2 s, enquanto `gemini-3.8-flash` e `gemini-flash-latest` não responderam em 45–60 s e `gemini-3.7-flash` retornou 503 "high demand". Em 06/12/2026, o próprio `gemini-3.5-flash` (e o `gemini-3.6-flash`) deixou de responder até a um "ok" em 20–25 s, e o chat esgotava o prazo de 60 s. Com a mesma chave, `gemini-3.5-flash-lite` respondeu em menos de 1 s e passou nos cenários testados: busca por preço (1,8 s), produtos esgotados (4,4 s, 5 chamadas de ferramenta; respondeu só o item esgotado da Tech Store, embora a Casa & Café também tenha um) e pedido para ver outra empresa (recusado). O modelo lite é menos capaz em raciocínio complexo, mas as perguntas de catálogo são simples, e a disponibilidade pesa mais numa demonstração. Trocar de modelo é só mudar a variável.
  - **Plano gratuito:** tem limites baixos: por minuto e, no teste com o `gemini-3.5-flash`, **20 requisições por dia por modelo** (não medido para o lite). Cada pergunta do chat consome de 2 a 6 requisições (uma por rodada de ferramentas, até 5, mais a resposta final), o que dá algo entre 3 e 10 perguntas por dia. O 429 vira 503 "busy" na API e, segundo os termos do Google, os prompts podem ser usados para melhorar os produtos. Para dados reais, use um projeto com faturamento.
- **Contrato neutro (`LlmClient`, em `llm-client.ts`):** o serviço de chat não importa nenhum SDK. Ele cria uma conversa (`createConversation`) e chama `begin()` e `continueWithToolResults()`. O adapter `gemini-llm-client.ts` traduz esse contrato para a API e guarda o histórico nativo da conversa.
  - **Assinaturas de raciocínio:** o histórico nativo inclui as `thoughtSignature`, que a Gemini exige que voltem intactas entre as rodadas de function calling.
  - **Alternativas descartadas:** usar os tipos do SDK diretamente no serviço, que o prenderia ao provedor (foi isso que tornou esta troca maior), e manter dois provedores com `LLM_PROVIDER`, que não tinha requisito (YAGNI).
- **Loop manual, com `automaticFunctionCalling.disable: true`:** precisamos controlar explicitamente o limite de 5 iterações, o prazo total e a injeção do tenant na execução de cada ferramenta. O SDK nunca executa funções por conta própria.
- **Ferramentas (somente leitura):**

  | Ferramenta | Argumentos | Retorno |
  |---|---|---|
  | `search_products` | `query`, `category`, `minPriceInCents`, `maxPriceInCents`, `inStockOnly`, `limit` ≤ 10 | id, nome, categoria, preço, estoque |
  | `get_product_details` | `productId` | detalhes de um produto do tenant |
  | `get_catalog_summary` | sem argumentos | até 10 categorias com contagem e estoque e o indicador `truncated` (aggregate filtrado por tenant, com `$limit`) |

- **Tenant:** `companyId` **não existe** nos schemas das ferramentas. `executeProductTool(context, name, args)` recebe o `companyId` pelo `context`, montado no backend a partir do usuário autenticado.
- **Validação:** os argumentos do modelo passam por `z.strictObject`. Qualquer campo extra, inclusive `companyId`, retorna `invalid_arguments` como `functionResponse` com `{ error }`, e a consulta não é executada. O JSON Schema enviado ao modelo (`parametersJsonSchema`, com `additionalProperties: false`) só orienta o modelo; a validação no servidor é a barreira real e não depende do provedor.
- **Chamadas por rodada:** a Gemini pode pedir várias ferramentas em paralelo. Só as 5 primeiras (`limits.chat.maxToolCallsPerRound`) são executadas; as demais recebem `too_many_tool_calls` sem tocar no banco. Assim, uma mensagem executa no máximo 25 ferramentas (até 50 operações no banco, porque a busca também conta o total). `toolsUsed` só lista nomes de ferramentas existentes.
- **Limite de iterações:** são até 5 rodadas de ferramentas. Se a 6ª resposta ainda pedir ferramenta, a API responde `422 CHAT_LIMIT_REACHED`, um código fora da tabela base do CLAUDE.md, escolhido para indicar "entrada válida, mas não foi possível concluir".
- **Histórico:** é considerado não confiável. Só são aceitas mensagens `user`/`assistant` com `content` em texto. `system`, `tool`, blocos e campos extras retornam 400. O histórico deve começar e terminar com `user`.
- **Respostas do provedor:**

  | Situação | Resposta |
  |---|---|
  | Bloqueio de segurança (`SAFETY`, `PROHIBITED_CONTENT`, prompt bloqueado etc.) | Mensagem educada |
  | `MAX_TOKENS` | Texto acompanhado de um aviso de interrupção |
  | Rate limit do provedor (429) | 503 |
  | Timeout ou prazo estourado | 502 |
  | Resposta inutilizável (`MALFORMED_FUNCTION_CALL`, `MISSING_THOUGHT_SIGNATURE`, `TOO_MANY_TOOL_CALLS` etc., ou chamada sem nome) | 502 genérico; só o `finishReason` vai para o log |
  | Outras falhas | 502 genérico |
  | Chave ausente | 503 |

  Detalhes do provedor não chegam ao cliente.
- **Prompt de sistema** definido só no backend: proíbe inventar dados, diferencia "não encontrado" e trata textos dos produtos como dados. A segurança **não depende** do prompt; está nas ferramentas.
- **Verificação:** os testes automatizados usam um cliente LLM falso (`backend/tests/fake-llm.ts`), sem rede e sem consumir cota. O fluxo com a API real foi validado manualmente com uma chave da Gemini API (dez/2026).

## 9. Erros e logs

- `AppError` e subclasses: 400, 401, 403, 404, 409, 422, 429, 502, 503. O handler central converte cada uma em `{ error: { code, message, issues? } }`. Erros do body-parser viram 400 ou 413. Qualquer outro erro vira 500 genérico.
- Logs (pino): cada chamada passa somente campos escolhidos explicitamente: `event`, `requestId`, `method`, `route` (sem query string), `status`, `userId`, `companyId`, `durationMs`, `errorName`, `errorCode` e, no chat e na inicialização, metadados não sensíveis como `providerStatus`, `finishReason`, `toolRounds`, `stopReason`, `port` e `signal`. O `redact` é uma segunda barreira. Nunca vão para o log: body, cookies, headers, mensagens de erro do Mongo (E11000 contém o e-mail) ou conteúdo do chat.

## 10. Banco e índices

- Na inicialização, `createIndexes()` cria os índices ausentes. Não usamos `syncIndexes()`, porque ele removeria índices criados fora do código.
- Preço armazenado em **centavos inteiros** (`priceInCents`), para evitar erros de ponto flutuante. O frontend converte para R$.
- O seed apaga o banco, por isso só roda fora de produção **e** contra um host local (lista de permissão).

## 11. Frontend

- O cliente HTTP central (`src/api/client.ts`) obtém o token CSRF, envia `X-CSRF-Token`, usa `credentials: "same-origin"` e converte erros em `ApiError`. Se o token CSRF for inválido, renova uma vez e repete a requisição.
- A sessão é derivada de `/api/auth/me`. O frontend nunca lê o token. Qualquer 401 durante o uso (por exemplo, JWT expirado) muda a sessão para anônima e leva ao login.
- Preço: a conversão segue o padrão pt-BR. "1.500" vale R$ 1.500,00; "19,90" e "19.90" valem R$ 19,90. Entradas ambíguas são recusadas. Há testes unitários em `frontend/src/utils/money.test.ts`. Os controles visuais por papel (por exemplo, esconder "Novo produto" de quem é `user`) **não são** segurança: o backend responde 403.
- Acessibilidade: `<dialog>` nativo no formulário de produto, `aria-live` no chat e nos avisos, `role="alert"` nos erros, link "pular para o conteúdo", labels em todos os campos e tabela que vira cartões no celular.

## 12. Implantação: requisitos e riscos

- MongoDB em replica set (Atlas já é replica set).
- HTTPS obrigatório (cookies `Secure`). Em desenvolvimento, Chrome, Edge e Firefox aceitam cookies `Secure` em `http://localhost`; o Safari historicamente não aceita. Frontend e API no mesmo site, com reverse proxy servindo `/api`. `TRUST_PROXY_HOPS` deve corresponder à topologia real.
- O rate limit em memória exige uma única instância; com várias, é preciso um store compartilhado.
- Segredos (`JWT_SECRET`, `CSRF_SECRET`, `GEMINI_API_KEY`) ficam somente em variáveis de ambiente. O servidor não inicia se estiverem ausentes ou fracos (menos de 32 caracteres).

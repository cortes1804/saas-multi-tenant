# Catálogo SaaS Multi-Tenant com Assistente de IA

Mini SaaS multiempresa: cada empresa (tenant) gerencia o próprio catálogo de produtos e conversa com um assistente de IA que consulta **somente** os produtos da empresa, por meio de *tool calling* real da Gemini API (Google AI Studio).

**Stack:** Node.js · Express 5 · MongoDB/Mongoose 9 · Zod 4 · React 19 · Vite 8 · TypeScript · Google Gemini API (`@google/genai`)

## Sumário

- [Funcionalidades](#funcionalidades)
- [Como executar](#como-executar)
- [Problemas comuns](#problemas-comuns)
- [Principais decisões](#principais-decisões)
- [Outras proteções](#outras-proteções)
- [Testes](#testes)
- [Estrutura](#estrutura)
- [API](#api)
- [Limitações conhecidas](#limitações-conhecidas)
- [Como o projeto foi desenvolvido](#como-o-projeto-foi-desenvolvido)

## Funcionalidades

- Cadastro público que cria **uma nova empresa e seu primeiro administrador** numa transação MongoDB.
- Login com JWT em cookie `httpOnly`/`Secure`/`SameSite=Strict`, com proteção CSRF e validação de `Origin`.
- Perfis `admin` (CRUD completo de produtos) e `user` (somente leitura), com autorização verificada no backend.
- Isolamento total entre empresas: recurso de outra empresa retorna **404**.
- Listagem paginada com busca (nome, descrição e categoria) e filtro por categoria.
- Chat autenticado: o modelo usa ferramentas **somente leitura** e o backend injeta o tenant do usuário logado.
- Seed com 2 empresas, 2 usuários por empresa e 12 produtos por empresa.
- 87 testes no backend (integração e unidade) e 25 no frontend.

## Como executar

Pré-requisitos: **Node.js ≥ 22.12** e npm. O MongoDB local é opcional (veja a opção B).

```bash
# 1. Dependências (frontend e backend, via npm workspaces)
npm install

# 2. Cria backend/.env com segredos aleatórios (não sobrescreve um .env existente)
npm run setup
#    Para usar o chat, preencha GEMINI_API_KEY em backend/.env (chave gerada no Google AI Studio).
#    A chave fica só no backend: nunca em variáveis VITE_* nem no frontend.

# 3. Terminal 1: banco de desenvolvimento (MongoDB em replica set na porta 27018, dados em backend/.data)
npm run db:dev

# 4. Terminal 2: popular o banco e subir a API (http://localhost:3000)
npm run seed
npm run dev:backend

# 5. Terminal 3: frontend (http://localhost:5173)
npm run dev:frontend
```

Acesse **http://localhost:5173** e entre com um dos usuários criados pelo seed:

| Empresa | Perfil | E-mail | Senha |
|---|---|---|---|
| Tech Store | admin | `admin@techstore.com` | `Senha@123` |
| Tech Store | user | `user@techstore.com` | `Senha@123` |
| Casa & Café | admin | `admin@casaecafe.com` | `Senha@123` |
| Casa & Café | user | `user@casaecafe.com` | `Senha@123` |

> São credenciais fictícias de demonstração, criadas apenas no banco local pelo `npm run seed`.

> Na primeira execução, `npm run db:dev` baixa o binário do MongoDB (por volta de 780 MB no Windows e menos no Linux/macOS) para o cache do usuário. Depois disso, ele inicia em segundos.

**Roteiro rápido de avaliação:**

1. Entre como `admin@techstore.com`, crie e edite um produto.
2. Saia e entre como `user@techstore.com`: os botões de edição somem. A barreira real é o backend: uma requisição válida (com sessão, `Origin` e token CSRF) de criação, edição ou exclusão feita por `user` recebe 403, como mostram os testes em `backend/tests/products.test.ts`.
3. No chat da Tech Store, pergunte *"Quais periféricos custam menos de R$ 300?"* ou *"Tem headset em estoque?"* (está zerado).
4. Entre como `admin@casaecafe.com` e pergunte no chat sobre notebooks: o assistente não encontra nada, porque só enxerga o catálogo da Casa & Café.

> O plano gratuito da Gemini API tem limites baixos (no teste com o `gemini-3.5-flash`, 20 requisições por dia por modelo; cada pergunta consome de 2 a 6, uma por rodada de ferramentas mais a resposta final). Se o limite for atingido, o chat responde que o serviço está ocupado (503).

### Opção B: usar um MongoDB já instalado

O cadastro usa transações, que **exigem replica set**. Para converter um MongoDB local em replica set de um nó:

1. No `mongod.cfg` (Windows: `C:\Program Files\MongoDB\Server\<versão>\bin\mongod.cfg`), adicione:
   ```yaml
   replication:
     replSetName: rs0
   ```
2. Reinicie o serviço (PowerShell como administrador): `Restart-Service MongoDB`.
3. Inicialize uma única vez no `mongosh`: `rs.initiate()`.
4. Em `backend/.env`: `MONGODB_URI=mongodb://127.0.0.1:27017/saas_multi_tenant?replicaSet=rs0`.

A API recusa iniciar sem replica set e explica o motivo (fail fast).

### Scripts (na raiz)

| Comando | O que faz |
|---|---|
| `npm run setup` | Cria `backend/.env` com segredos aleatórios |
| `npm run db:dev` | Sobe o MongoDB de desenvolvimento em replica set |
| `npm run seed` | **Apaga** o banco local e cria os dados de demonstração (bloqueado fora de localhost e em produção) |
| `npm run dev:backend` / `npm run dev:frontend` | Servidores de desenvolvimento |
| `npm test` | Testes do backend (com MongoDB em memória próprio) e do frontend |
| `npm run typecheck` · `npm run lint` · `npm run build` | Verificações dos dois projetos |

### Problemas comuns

| Sintoma | Causa provável e solução |
|---|---|
| Login mostra "O servidor está indisponível no momento" | A API não está rodando. Confira se `npm run dev:backend` está ativo e mostrou `server.started` na porta 3000. |
| A API não inicia com `ECONNREFUSED` ou `Server selection timed out` | O MongoDB não está rodando ou não responde como replica set. Inicie `npm run db:dev` (ou veja a opção B). |
| A API não inicia com `MongoDB must run as a replica set` | O MongoDB está rodando, mas sem replica set. Use `npm run db:dev` ou siga a opção B. |
| "E-mail ou senha inválidos" com os usuários da tabela | O banco está vazio. Rode `npm run seed` com o `npm run db:dev` ativo. |
| O chat responde que o assistente está indisponível | `GEMINI_API_KEY` vazia em `backend/.env`, cota do plano gratuito esgotada ou modelo sobrecarregado (a resposta demora até 60 s). Preencha a chave ou troque `GEMINI_MODEL` e reinicie a API. |
| O login funciona, mas a sessão não se mantém | Navegador que não aceita cookie `Secure` em `http://localhost` (Safari). Use Chrome, Edge ou Firefox. |

## Principais decisões

Cada decisão abaixo traz o motivo e a alternativa descartada. O registro completo, com versões das dependências e todos os limites, está em [`docs/DECISOES_TECNICAS.md`](docs/DECISOES_TECNICAS.md).

### 1. O tenant vem do banco, nunca do cliente nem do token

O JWT carrega apenas `sub` (id do usuário), `iat` e `exp`. A cada requisição, o middleware de autenticação busca o usuário pelo `sub` e obtém dele `companyId` e papel. O `companyId` nunca é lido do body, da query, de headers, do token nem dos argumentos do modelo de IA.

- **Por quê:** se o papel ou o tenant estivessem no token, um token emitido antes de uma mudança continuaria valendo até expirar. Buscar no banco também faz com que um usuário removido perca o acesso na hora (401).
- **Custo:** uma consulta por requisição, por chave primária.
- **Alternativa descartada:** `companyId` como claim do JWT, que economiza a consulta, mas confia num dado que pode estar desatualizado.

### 2. Isolamento explícito nos repositórios

Todo método de `productRepository` recebe `companyId` como **primeiro parâmetro** e filtra `{ _id, companyId }` diretamente na consulta, inclusive em contagens e no `aggregate`. Fora dos repositórios (e dos testes), importar um model é erro de lint, pela regra `no-restricted-imports` do ESLint.

- **Por quê:** o filtro de tenant fica visível em cada consulta e é fácil de auditar. O lint impede acessar os models por fora dos repositórios, o parâmetro obrigatório impede chamar o repositório sem tenant, e os testes de isolamento verificam que o filtro é de fato aplicado.
- **Exceções conscientes:** o login (busca por e-mail) e a resolução da sessão (busca pelo `sub` do token) consultam usuários sem `companyId`, porque acontecem antes de o tenant ser conhecido: são elas que o descobrem. O e-mail é único globalmente e o `sub` vem de um token assinado.
- **Alternativa descartada:** um plugin global do Mongoose que injeta o tenant automaticamente. Ele é implícito: depende de contexto assíncrono para saber o tenant e de o hook cobrir todo tipo de operação, e uma lacuna não aparece na leitura do código.

### 3. Recurso de outra empresa retorna 404, não 403

Produto inexistente e produto de outra empresa recebem exatamente a mesma resposta.

- **Por quê:** um 403 confirmaria que o id existe em outro tenant, o que já é um vazamento de informação.

### 4. JWT em cookie `httpOnly` + CSRF *signed double-submit*

O token fica num cookie `httpOnly`, `Secure` e `SameSite=Strict`, e nunca aparece no corpo das respostas. Como o navegador envia o cookie automaticamente, as requisições que alteram estado exigem o header `X-CSRF-Token`, com um token assinado por HMAC que precisa coincidir com um cookie. O token não é vinculado à sessão, porque precisa existir antes do login para proteger também o próprio login contra CSRF. O header `Origin` também é validado contra a lista de origens permitidas.

- **Por quê:** JavaScript não consegue ler um cookie `httpOnly`, então um XSS não rouba a sessão (embora ainda possa agir em nome do usuário enquanto a página estiver aberta). O preço disso é precisar de proteção CSRF, implementada aqui em três camadas (token, `Origin` e `SameSite`).
- **Alternativa descartada:** token em `localStorage` com header `Authorization`, que dispensa CSRF, mas expõe o token a qualquer script da página.
- **Implementação própria (~60 linhas) em vez da biblioteca `csrf-csrf`:** para que o mecanismo fique visível e explicável.

### 5. Senhas com Argon2id e login sem enumeração de contas

Argon2id com os parâmetros mínimos recomendados pela OWASP (19 MiB, 2 iterações). No login com e-mail inexistente, a API também executa a verificação sobre um hash fictício e devolve a mesma mensagem, para que o tempo de resposta não revele quais e-mails estão cadastrados.

- **Alternativa descartada:** bcrypt, que não exige memória e por isso resiste menos a ataques com GPU; a OWASP o recomenda apenas para sistemas legados.

### 6. Cadastro atômico em transação, com MongoDB em replica set

O cadastro cria a empresa e o primeiro administrador numa transação. Se o e-mail já existir, a empresa é desfeita e a API responde 409, sem ecoar o e-mail na resposta. O cadastro sempre cria uma **nova** empresa: não existe forma de entrar numa empresa existente.

- **Consequência:** transações exigem replica set. Para que isso não atrapalhe quem vai rodar o projeto, `npm run db:dev` sobe um replica set local sem instalação manual, e a API se recusa a iniciar com uma explicação se o banco não for replica set.

### 7. Validação estrita: campos desconhecidos são rejeitados, não ignorados

Body, params e query passam por schemas Zod `strictObject`. Enviar `companyId` ou `role` no cadastro ou num produto retorna **400**, em vez de ser descartado em silêncio. ObjectIds inválidos retornam 400 antes de qualquer consulta, e o texto de busca é limitado e escapado antes de ser usado em `$regex`.

- **Por quê:** ignorar campos esconderia tentativas de *mass assignment* e bugs do cliente. O model de produto ainda tem `companyId` imutável e `strict: "throw"` como segunda barreira.

### 8. Tool calling com loop manual e tenant injetado pelo backend

O SDK da Gemini é configurado para **não** executar funções automaticamente. O backend controla o loop e oferece três ferramentas somente leitura: `search_products`, `get_product_details` e `get_catalog_summary`.

- `companyId` **não existe** no schema das ferramentas. O backend o injeta na execução, a partir do usuário autenticado.
- Os argumentos enviados pelo modelo passam por validação estrita no servidor. Se o modelo (ou um prompt malicioso) incluir `companyId` ou qualquer outro campo, a ferramenta não é executada e o modelo recebe um erro.
- Limites: no máximo 5 iterações de ferramentas por mensagem (depois disso, 422), 5 chamadas por rodada, 10 itens por ferramenta (produtos ou categorias, com aviso quando a lista é cortada) e somente os campos necessários, timeout por chamada, prazo total de 60 s e limite de tokens de saída.
- O histórico enviado pelo cliente não é confiável: só são aceitas mensagens `user` e `assistant` em texto. `system`, mensagens de ferramenta e campos extras retornam 400.
- **Por quê:** a segurança não depende do prompt nem de o modelo "obedecer". Mesmo um modelo totalmente manipulado só consegue chamar consultas de leitura, já restritas ao tenant de quem está logado.
- **Alternativa descartada:** *automatic function calling* do SDK, que é mais simples, mas tira do backend o controle sobre os limites e sobre a injeção do tenant.

### 9. Provedor de IA atrás de um contrato neutro (`LlmClient`)

O serviço de chat não importa nenhum SDK. Ele conversa com a interface `LlmClient`, e o adapter `gemini-llm-client.ts` faz a tradução para a Gemini API.

- **Por quê:** o projeto começou com outro provedor e migrou para a Gemini durante o desenvolvimento. A troca mostrou o custo de ter tipos do SDK espalhados pelo serviço, e o contrato isola isso. Ele também permite testar o chat com um cliente falso, sem rede.
- **Alternativa descartada:** suportar vários provedores ao mesmo tempo, que não era requisito (YAGNI).
- **Modelo:** `gemini-3.5-flash-lite` (configurável em `GEMINI_MODEL`). Nos testes reais de 06/12/2026, `gemini-3.5-flash` e `gemini-3.6-flash` ficaram sem responder por mais de 20 s, enquanto o lite respondeu em 1 a 5 s e acertou os cenários de busca, estoque e isolamento entre empresas. Ele é menos capaz em raciocínio complexo, mas as perguntas de catálogo são simples, e a disponibilidade pesa mais numa demonstração.

### 10. Preços em centavos inteiros

O backend armazena `priceInCents` como inteiro, e o frontend converte de e para reais no padrão pt-BR ("1.500" = R$ 1.500,00; "19,90" = R$ 19,90; entradas ambíguas são recusadas).

- **Por quê:** ponto flutuante não representa centavos com exatidão (`0.1 + 0.2 !== 0.3`).

### 11. Dependências mínimas

`fetch` nativo em vez de axios, `--env-file` do Node em vez de dotenv, CSS próprio em vez de uma biblioteca de UI e CSRF próprio. As dependências de runtime e as principais de desenvolvimento têm versão e motivo registrados em `docs/DECISOES_TECNICAS.md`.

## Outras proteções

- **HTTP:** Helmet, `x-powered-by` desabilitado, CORS com lista explícita de origens vinda do ambiente e body JSON limitado a 20 kb.
- **Rate limiting:** global e mais restrito em login, cadastro e chat. `trust proxy` é configurado pelo número de proxies (`TRUST_PROXY_HOPS`) e nunca como `true`, que permitiria falsificar o IP.
- **NoSQL injection:** nenhum objeto vindo do cliente vira filtro; só valores primitivos validados.
- **Atualizações:** somente `$set` com os campos permitidos.
- **Respostas:** DTOs explícitos, sem hash de senha nem campos internos. Produtos nunca expõem `companyId`; a sessão (`/api/auth/me`) expõe apenas id e nome da própria empresa.
- **Erros:** handler central com 400, 401, 403, 404, 409, 413, 422, 429, 500, 502 e 503, no formato `{ "error": { "code", "message", "issues?" } }`, sem stack traces nem mensagens do banco.
- **Logs:** estruturados (pino). Cada log recebe somente campos escolhidos explicitamente (ids, rota, status, códigos de erro, métricas), com `redact` como segunda barreira. Nunca registram senhas, tokens, cookies, bodies ou conteúdo do chat.
- **Configuração:** variáveis de ambiente validadas na inicialização; a API não sobe com segredos ausentes ou curtos.

## Testes

```bash
npm test
```

Os testes rodam contra um replica set MongoDB em memória e um cliente LLM falso, então não dependem de rede nem consomem a cota da API. Cenários cobertos:

- Isolamento entre empresas: a empresa A não lê, não edita nem exclui produtos da B (404).
- Envio de `companyId` ou `role` no cadastro e nos produtos retorna 400.
- `user` não cria, não edita nem exclui produtos (403).
- Token ausente, inválido, expirado, com algoritmo não permitido (HS512 e `none`) ou de usuário removido retorna 401.
- Cadastro sempre cria uma nova empresa; e-mail duplicado retorna 409 sem deixar empresa órfã.
- CSRF: token ausente, divergente ou forjado e `Origin` ausente ou estranho retornam 403.
- Tool calling rejeita `companyId` injetado, respeita o tenant autenticado e não interpreta operadores nem regex.
- Histórico com mensagens `system` ou de ferramenta retorna 400.
- O limite de 5 iterações de tool calling é respeitado; o rate limit de login retorna 429.
- Adapter da Gemini API: tradução de mensagens, chamadas de função e erros do provedor.
- Frontend: conversão de preço no padrão pt-BR e mensagens de erro exibidas ao usuário.

Além dos testes automatizados, o chat foi validado manualmente com uma chave real da Gemini API.

## Estrutura

```text
backend/
  src/
    app.ts, server.ts         # montagem do Express e inicialização
    config/                   # env validado (Zod), limites, conexão Mongo
    middlewares/              # autenticação, papel, CSRF, Origin, rate limit, erros, logs
    modules/
      auth/                   # cadastro, login, sessão JWT, hash de senha
      companies/ users/       # models + repositórios
      products/               # model, schemas, repositório, service, controller, rotas
      chat/                   # loop de tool calling, ferramentas, contrato LlmClient e adapter da Gemini API
    shared/                   # erros da aplicação, validação de entrada, logger
    scripts/seed.ts
  scripts/                    # db:dev e setup
  tests/                      # testes de integração (Vitest + Supertest)
frontend/
  src/
    api/                      # cliente HTTP central (cookie + CSRF) e endpoints
    auth/                     # contexto de sessão
    components/ pages/        # layout, rotas protegidas, telas
docs/
  DECISOES_TECNICAS.md        # decisões, alternativas, versões e limites
  GUIA_DE_APRENDIZADO.md      # explicação didática do código
```

Fluxo de uma requisição no backend:

```text
helmet/cors/rate-limit/json → Origin → CSRF → autenticação → papel → controller → service → repository → MongoDB
```

Controllers tratam o HTTP, services concentram as regras de negócio sem conhecer o Express, e repositórios são os únicos que acessam os models.

## API

| Método | Rota | Acesso |
|---|---|---|
| GET | `/api/auth/csrf-token` | público (emite o token CSRF) |
| POST | `/api/auth/register` | público: cria empresa e admin |
| POST | `/api/auth/login` · `/api/auth/logout` | público |
| GET | `/api/auth/me` | autenticado |
| GET | `/api/products?page&limit&search&category` | admin, user |
| GET | `/api/products/:productId` | admin, user |
| POST · PATCH · DELETE | `/api/products[/:productId]` | **somente admin** (user recebe 403) |
| POST | `/api/chat` | admin, user |
| GET | `/api/health` | público (verificação de saúde) |

Requisições que alteram estado exigem o header `X-CSRF-Token` e um `Origin` permitido.

## Limitações conhecidas

- O logout apaga o cookie, mas um JWT já emitido continua válido até expirar (no máximo 1 h). É consequência de sessão sem estado e sem refresh token; revogar exigiria estado no servidor (denylist ou versão de sessão).
- O rate limiting é guardado em memória e vale por instância. Com várias instâncias, é preciso um store compartilhado (por exemplo, Redis).
- Frontend e API precisam estar no mesmo *site* por causa do `SameSite=Strict`. Em desenvolvimento, o proxy do Vite cuida disso; em produção, um reverse proxy deve servir `/api`.
- O cadastro responde 409 para e-mail já existente (exigido pela especificação), o que permite descobrir e-mails cadastrados por esse endpoint. O rate limit de 5 cadastros a cada 15 minutos por IP reduz esse risco.
- Os cookies não usam o prefixo `__Host-`, que seria recomendado em produção sob HTTPS.
- Em desenvolvimento, use Chrome, Edge ou Firefox: eles aceitam cookies `Secure` em `http://localhost`. O Safari historicamente não aceita; com ele, use HTTPS.
- No plano gratuito da Gemini API, o Google pode usar os prompts para melhorar seus produtos. Para dados reais, use um projeto com faturamento.

## Como o projeto foi desenvolvido

O desenvolvimento usou o Claude Code como assistente de programação. As regras de engenharia e de segurança que guiaram o trabalho estão versionadas em [`CLAUDE.md`](CLAUDE.md), e cada etapa passou por um agente revisor independente ([`.claude/agents/code-reviewer.md`](.claude/agents/code-reviewer.md)) antes de ser considerada concluída, além de typecheck, lint, build e testes.

O arquivo [`docs/GUIA_DE_APRENDIZADO.md`](docs/GUIA_DE_APRENDIZADO.md) explica o código, os conceitos e os trade-offs com exemplos reais do projeto.

# Catálogo SaaS Multi-Tenant com Assistente de IA

Mini SaaS multiempresa: cada empresa (tenant) gerencia o próprio catálogo de produtos e conversa com um assistente de IA que consulta **somente** os produtos da empresa, por meio de *tool calling* real da Gemini API (Google AI Studio).

**Stack:** Node.js · Express 5 · MongoDB/Mongoose 9 · Zod 4 · React 19 · Vite 8 · TypeScript · Google Gemini API (`@google/genai`)

## Funcionalidades

- Cadastro público que cria **uma nova empresa e seu primeiro administrador** numa transação MongoDB.
- Login com JWT em cookie `httpOnly`/`Secure`/`SameSite=Strict`, com proteção CSRF e validação de `Origin`.
- Perfis `admin` (CRUD completo de produtos) e `user` (somente leitura), com autorização verificada no backend.
- Isolamento total entre empresas: recurso de outra empresa retorna **404**.
- Chat autenticado: o modelo usa ferramentas **somente leitura** e o backend injeta o tenant do usuário logado.
- Seed com 2 empresas, 2 usuários e 12 produtos por empresa.
- 85 testes no backend: integração (isolamento, autenticação, CSRF, permissões e tool calling) e unidade do adapter da Gemini API; e 21 testes unitários no frontend (conversão de preços).

## Executar em menos de 5 minutos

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

Acesse **http://localhost:5173** e entre com um dos usuários do seed (senha `Senha@123` para todos):

| Empresa | Admin | Usuário comum |
|---|---|---|
| Tech Store | `admin@techstore.com` | `user@techstore.com` |
| Casa & Café | `admin@casaecafe.com` | `user@casaecafe.com` |

> Na primeira execução, `npm run db:dev` baixa o binário do MongoDB (por volta de 780 MB no Windows e menos no Linux/macOS) para o cache do usuário. Depois disso, ele inicia em segundos.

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

## Scripts (na raiz)

| Comando | O que faz |
|---|---|
| `npm run setup` | Cria `backend/.env` com segredos aleatórios |
| `npm run db:dev` | Sobe o MongoDB de desenvolvimento em replica set |
| `npm run seed` | **Apaga** o banco local e cria os dados de demonstração (bloqueado fora de localhost e em produção) |
| `npm run dev:backend` / `npm run dev:frontend` | Servidores de desenvolvimento |
| `npm test` | Testes do backend (com MongoDB em memória próprio) e do frontend |
| `npm run typecheck` · `npm run lint` · `npm run build` | Verificações dos dois projetos |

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
  GUIA_DE_APRENDIZADO.md      # explicação didática do código para entrevista
```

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

Requisições que alteram estado exigem o header `X-CSRF-Token` e um `Origin` permitido. Erros seguem o formato `{ "error": { "code", "message", "issues?" } }`.

## Segurança: resumo

Os detalhes e as alternativas consideradas estão em [`docs/DECISOES_TECNICAS.md`](docs/DECISOES_TECNICAS.md).

- **Tenant:** o `companyId` vem do usuário carregado do banco a cada requisição, nunca do cliente, do token ou do modelo de IA. Todo método de repositório privado recebe `companyId` como primeiro parâmetro.
- **Validação:** schemas Zod estritos rejeitam campos desconhecidos (400), ObjectIds são validados e termos de busca são escapados antes do `$regex`.
- **HTTP:** Helmet, CORS com lista explícita de origens, rate limiting (global, login, cadastro e chat) e body limitado a 20 kb.
- **IA:** ferramentas somente leitura validadas por schema estrito, no máximo 5 iterações de tool calling, prazo total de 60 s, histórico do cliente tratado como não confiável e API key apenas no backend.
- **Logs:** estruturados, apenas com campos permitidos; nada de senhas, tokens, bodies ou conteúdo do chat.

## Testes

```bash
npm test
```

Os testes rodam contra um replica set MongoDB em memória e um cliente LLM falso, então não consomem créditos da API. Cenários cobertos:

- Isolamento entre empresas: a empresa A não lê, não edita nem exclui produtos da B (404).
- Envio de `companyId` ou `role` no cadastro e nos produtos retorna 400.
- `user` não cria, não edita nem exclui produtos (403).
- Token ausente, inválido, expirado, com algoritmo não permitido (HS512 e `none`) ou de usuário removido retorna 401.
- Cadastro sempre cria uma nova empresa; e-mail duplicado retorna 409 sem deixar empresa órfã.
- CSRF: token ausente, divergente ou forjado e `Origin` ausente ou estranho retornam 403.
- Tool calling rejeita `companyId` injetado, respeita o tenant autenticado e não interpreta operadores nem regex.
- Histórico com mensagens `system` ou de ferramenta retorna 400.
- O limite de 5 iterações de tool calling é respeitado; o rate limit de login retorna 429.
- Frontend: conversão de preço no padrão pt-BR ("1.500" = R$ 1.500,00; "19,90" e "19.90" = R$ 19,90).

## Limitações conhecidas

- O logout apaga o cookie, mas um JWT já emitido continua válido até expirar (no máximo 1 h). É consequência de sessão sem estado e sem refresh token.
- O rate limiting é guardado em memória e vale por instância. Com várias instâncias, é preciso um store compartilhado (por exemplo, Redis).
- Frontend e API precisam estar no mesmo *site* por causa do `SameSite=Strict`. Em desenvolvimento, o proxy do Vite cuida disso.
- Em desenvolvimento, use Chrome, Edge ou Firefox: eles aceitam cookies `Secure` em `http://localhost`. O Safari historicamente não aceita; com ele, use HTTPS.

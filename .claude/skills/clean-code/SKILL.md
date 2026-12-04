---
name: clean-code
description: Apply and audit Clean Code principles, SOLID, maintainability, readability, refactoring and software design decisions. Use when creating, modifying, reviewing or refactoring code, especially TypeScript, React, Node.js, Express and MongoDB.
---

# Clean Code Engineering Skill

## 1. Objetivo e relação com o CLAUDE.md

Esta skill traz critérios práticos para escrever e avaliar código. As regras obrigatórias de segurança, multi-tenancy, autenticação e IA estão no `CLAUDE.md` e não são repetidas aqui: os exemplos abaixo mostram como aplicá-las com código limpo.

Não basta funcionar. O código deve comunicar sua intenção, ter responsabilidades claras, evitar complexidade desnecessária e permitir evolução segura.

Aplique estas orientações a todo código novo ou modificado. Não refatore indiscriminadamente código fora do escopo da tarefa.

Os exemplos usam Zod apenas para ilustrar. A biblioteca de validação será escolhida conforme a seção de dependências do `CLAUDE.md`, e a API exata deve ser conferida na documentação da versão adotada.

## 2. Pilares de qualidade

- **Legibilidade:** outra pessoa entende o propósito sem reconstruir mentalmente a execução.
- **Simplicidade:** a menor complexidade que resolve corretamente o requisito.
- **Responsabilidade:** cada módulo tem finalidade e limites claros.
- **Consistência:** nomes, estruturas, erros e padrões seguem uma convenção uniforme.
- **Testabilidade:** regras de negócio são verificáveis sem infraestrutura desnecessária.

## 3. Nomenclatura

- Nomes representam conceitos de negócio e são específicos, não genéricos.
- Sem abreviações obscuras; verbos para ações, substantivos para entidades.
- Nomes não escondem efeitos colaterais nem dependem de comentários para fazer sentido.

```typescript
// Inadequado
const p = await getData(id);

// Adequado
const product = await productRepository.findById(companyId, productId);
```

## 4. Funções

- Uma responsabilidade principal e apenas os parâmetros necessários.
- Sem efeitos colaterais inesperados; resultados previsíveis.
- Early return quando melhora a leitura; evite aninhamento profundo.
- Não misture validação, persistência, HTTP e regra de negócio na mesma função.

### Exemplo inadequado

```typescript
async function createProduct(req: any, res: any) {
  const { name, price, companyId } = req.body;
  if (name) {
    if (price > 0) {
      const product = await Product.create({ name, price, companyId });
      return res.json(product);
    }
  }
  return res.status(400).json({ message: "Invalid product" });
}
```

Problemas: `any`; `companyId` vindo do body; model acessado fora do repositório; validação incompleta e aninhada; HTTP misturado com regra de negócio; sem tratamento de erro.

### Exemplo adequado

```typescript
async function createProduct(request: AuthenticatedRequest, response: Response) {
  const product = await productService.create(request.auth.companyId, request.body);
  return response.status(201).json(product);
}
```

O controller apenas coordena. Quando ele executa, o middleware de autenticação já carregou `request.auth` do banco e o middleware de validação já substituiu `request.body` pelo resultado do schema estrito. Erros seguem para o handler central.

## 5. Camadas

```text
Request -> Autenticação -> Autorização -> Validação -> Controller -> Service -> Repository -> MongoDB
```

- **Controller:** interpreta a requisição, obtém o contexto autenticado, aciona o service e monta a resposta.
- **Service:** regras de negócio; não depende de `Request`/`Response` do Express.
- **Repository:** persistência de uma entidade; recebe `companyId` como primeiro parâmetro.
- **Middleware:** preocupações transversais. **Schema:** contrato de entrada.

Mantenha a arquitetura proporcional ao sistema. Não crie interfaces, factories ou repositórios genéricos sem necessidade demonstrável.

## 6. Validação de entrada com schemas estritos

Um schema define o contrato de entrada e a origem dos tipos. Use objetos estritos, que **rejeitam** campos desconhecidos em vez de descartá-los em silêncio.

```typescript
import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

export const createProductBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  price: z.number().positive(),
  description: z.string().trim().max(1000).optional(),
});

export const updateProductBodySchema = createProductBodySchema.partial();

export const productParamsSchema = z.strictObject({
  productId: objectIdSchema,
});

export type CreateProductInput = z.infer<typeof createProductBodySchema>;
export type UpdateProductInput = z.infer<typeof updateProductBodySchema>;
```

Comportamento esperado:

```typescript
createProductBodySchema.safeParse({ name: "Caneta", price: 5 });
// success: true

createProductBodySchema.safeParse({ name: "Caneta", price: 5, companyId: "..." });
// success: false; issue "unrecognized_keys" -> 400
```

Middleware de validação do body:

```typescript
function validateBody(schema: z.ZodType) {
  return (request: Request, _response: Response, next: NextFunction) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      return next(new ValidationError(result.error.issues));
    }
    request.body = result.data;
    return next();
  };
}
```

- Valide body, params e query, cada um com seu schema estrito.
- No Express 5, `request.query` não pode ser reatribuído: guarde query e params validados em um local tipado (ex.: `response.locals`).
- `mongoose.isValidObjectId` aceita qualquer string de 12 caracteres; prefira validar o formato de 24 caracteres hexadecimais.
- A resposta de validação informa caminho e motivo do problema, sem ecoar os valores recebidos.

## 7. Erros e logs seguros

- Diferencie erros esperados (validação, não encontrado, conflito) de falhas inesperadas.
- Use classes de erro de aplicação consistentes, derivadas de uma base comum (ex.: `AppError`), e um handler HTTP central.
- Não converta indiscriminadamente um erro de domínio conhecido em erro interno.
- Nunca use catch vazio nem retorne sucesso quando a operação falhou.

### Exemplo inadequado

```typescript
try {
  await saveProduct(product);
} catch {
  return null;
}

// Também inadequado: registra o objeto de erro completo.
logger.error("Failed to persist product", { error });
```

O objeto de erro completo pode conter valores sensíveis. A mensagem do erro E11000 do MongoDB inclui o valor duplicado (por exemplo, um e-mail), `keyValue` repete esse valor e a primeira linha do stack repete a mensagem.

### Exemplo adequado

```typescript
const MONGO_DUPLICATE_KEY_CODE = 11000;

interface SafeErrorLog {
  errorName: string;
  errorCode?: string | number;
}

function toSafeErrorLog(error: unknown): SafeErrorLog {
  if (!(error instanceof Error)) {
    return { errorName: "NonErrorThrown" };
  }
  const code =
    "code" in error && (typeof error.code === "string" || typeof error.code === "number")
      ? error.code
      : undefined;
  return { errorName: error.name, errorCode: code };
}

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === MONGO_DUPLICATE_KEY_CODE;
}

async function registerCompany(input: RegisterCompanyInput) {
  try {
    return await createCompanyWithAdmin(input);
  } catch (error: unknown) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isDuplicateKeyError(error)) {
      logger.warn({ event: "registration.duplicate_key", ...toSafeErrorLog(error) });
      throw new ConflictError("Registration conflicts with an existing record");
    }
    logger.error({ event: "registration.failed", ...toSafeErrorLog(error) });
    throw new InternalServerError("Unable to complete registration");
  }
}
```

O `catch` segue três caminhos, nesta ordem:

1. **Erro da aplicação** (`AppError` e subclasses, como `ValidationError` ou `NotFoundError`): já está classificado e é repropagado sem alteração.
2. **Duplicidade do MongoDB** (código 11000): vira `ConflictError` (409) com mensagem genérica. O valor duplicado, `keyValue` e a mensagem original não chegam ao cliente nem ao log.
3. **Qualquer outra falha**: é inesperada, registrada como erro e convertida em `InternalServerError` (500).

Os logs contêm somente campos escolhidos explicitamente: o evento e o nome e o código do erro. O exemplo usa o cadastro porque o índice único de e-mail é a origem real do erro 11000 neste projeto.

## 8. TypeScript

- Evite `any`; use `unknown` para dados desconhecidos e reduza o tipo por validação.
- Evite casts e tipos redundantes; derive tipos dos schemas quando possível.
- Use unions discriminadas quando melhorarem a modelagem.
- Diferencie, nos tipos, dados validados de dados ainda não confiáveis.

```typescript
type UserRole = "admin" | "user";

interface AuthContext {
  userId: string;
  companyId: string;
  role: UserRole;
}

function isAdmin(auth: AuthContext): boolean {
  return auth.role === "admin";
}
```

## 9. Repositórios com Mongoose

O repositório é o único lugar que conhece o model. O escopo de tenant fica explícito na assinatura e no filtro.

```typescript
const PUBLIC_PRODUCT_FIELDS = "name price description createdAt updatedAt";

export const productRepository = {
  findById(companyId: string, productId: string) {
    return ProductModel.findOne({ _id: productId, companyId })
      .select(PUBLIC_PRODUCT_FIELDS)
      .lean();
  },

  update(companyId: string, productId: string, changes: UpdateProductInput) {
    return ProductModel.findOneAndUpdate(
      { _id: productId, companyId },
      { $set: changes },
      { new: true, runValidators: true },
    )
      .select(PUBLIC_PRODUCT_FIELDS)
      .lean();
  },
};
```

- `changes` vem do schema estrito de atualização, que define os campos permitidos.
- `null` como retorno significa "não encontrado neste tenant", e o service traduz isso em `NotFoundError` (404).
- Use projeções, paginação e índices alinhados às consultas reais. Evite consultas repetidas.
- Confira as opções de `findOneAndUpdate` na documentação da versão do Mongoose adotada.

## 10. Ferramentas de IA

Separe o contrato da ferramenta (nome, descrição, schema de argumentos) de sua execução. O contexto de tenant chega por um parâmetro próprio, fornecido pelo backend e nunca pelos argumentos do modelo.

```typescript
interface ToolExecutionContext {
  companyId: string;
}

async function executeSearchProducts(context: ToolExecutionContext, rawArguments: unknown) {
  const parsed = searchProductsArgumentsSchema.safeParse(rawArguments);
  if (!parsed.success) {
    return { error: "invalid_arguments" };
  }
  return productRepository.search(context.companyId, parsed.data.query, MAX_TOOL_RESULTS);
}
```

O executor é uma função pura de orquestração, testável sem chamar o provedor de LLM.

## 11. React

- Componentes com responsabilidade clara; extraia hooks quando houver reutilização ou complexidade real.
- Não use `useEffect` para o que pode ser calculado na renderização ou tratado em handlers.
- Evite estado duplicado e valores derivados armazenados.
- Use contexto somente quando houver compartilhamento real; evite prop drilling excessivo.
- Trate carregamento, vazio, erro e sucesso.
- A comunicação com a API fica em um cliente centralizado, fora dos componentes de apresentação.
- Não divida cada trecho de JSX em um componente sem benefício concreto.

## 12. Refatoração consciente

Refatorar é melhorar a estrutura preservando o comportamento.

1. Identifique o problema concreto e o comportamento atual.
2. Identifique os contratos que não podem mudar e o risco.
3. Faça alterações pequenas, sem misturar melhorias não relacionadas.
4. Verifique a equivalência funcional executando as verificações.
5. Documente mudanças arquiteturais relevantes.

## 13. Escolha entre alternativas

Avalie, nesta ordem: correção, segurança, simplicidade, manutenibilidade, compatibilidade com a arquitetura, desempenho quando relevante, testabilidade e maturidade.

Mais recente não é automaticamente melhor. Mais sofisticado não é automaticamente mais profissional. Menor não é automaticamente mais simples. Explique os trade-offs.

## 14. Checklist de revisão

- **Legibilidade:** nomes claros, fluxo fácil de acompanhar, funções sem complexidade excessiva.
- **Arquitetura:** responsabilidades nas camadas corretas, sem abstrações ou dependências desnecessárias.
- **Contratos:** schemas estritos em todas as entradas; tipos derivados dos schemas; repositórios com `companyId` como primeiro parâmetro.
- **Erros e logs:** sem catch vazio; classificação correta; logs apenas com campos permitidos.
- **Manutenção:** sem duplicação relevante nem código morto.
- **Segurança:** conferida contra o `CLAUDE.md`.
- **Validação:** build, typecheck, lint e testes pertinentes efetivamente executados.
- **Documentação:** decisões justificadas e coerentes com o código.

## 15. Classificação dos problemas

- **CRITICAL:** vulnerabilidade, vazamento entre tenants, exposição de segredos, bypass de autorização ou corrupção grave de dados.
- **HIGH:** erro funcional relevante ou falha de regra de negócio.
- **MEDIUM:** problema de organização, duplicação importante, acoplamento excessivo ou tratamento inadequado de situações previsíveis.
- **LOW:** melhorias pontuais de legibilidade, nomenclatura e consistência.

Cada apontamento informa arquivo e localização, problema, consequência, justificativa técnica e correção recomendada. Não apresente preferências pessoais como defeitos.

## 16. Princípio de encerramento

O objetivo é a solução mais simples, segura, legível e sustentável que resolva corretamente o problema. Clean Code é uma prática contínua de engenharia, não uma coleção de regras estéticas.

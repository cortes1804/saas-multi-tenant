import { z } from "zod";

const MIN_SECRET_LENGTH = 32;

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(MIN_SECRET_LENGTH),
  CSRF_SECRET: z.string().min(MIN_SECRET_LENGTH),
  ALLOWED_ORIGINS: z
    .string()
    .min(1)
    .transform((value) => value.split(",").map((origin) => origin.trim()).filter(Boolean))
    .pipe(z.array(z.url()).min(1)),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  // Vazia = chat desabilitado (a API responde 503); o restante da aplicação funciona normalmente.
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
  LLM_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(16000).default(4096),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    // Fail fast: lista apenas os nomes das variáveis inválidas, nunca seus valores.
    const invalidKeys = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid environment configuration: ${invalidKeys.join(", ")}`);
  }
  if (result.data.JWT_SECRET === result.data.CSRF_SECRET) {
    throw new Error("Invalid environment configuration: JWT_SECRET and CSRF_SECRET must differ");
  }
  return result.data;
}

export const env = loadEnv();

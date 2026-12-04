import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

/** Cria backend/.env a partir do .env.example com segredos aleatórios. Nunca sobrescreve um .env existente. */
const TARGET = ".env";

if (existsSync(TARGET)) {
  console.log(".env já existe; nada foi alterado.");
} else {
  const secret = () => randomBytes(48).toString("base64url");
  const content = readFileSync(".env.example", "utf8")
    .replace(/^JWT_SECRET=$/m, `JWT_SECRET=${secret()}`)
    .replace(/^CSRF_SECRET=$/m, `CSRF_SECRET=${secret()}`);
  writeFileSync(TARGET, content);
  console.log(".env criado com JWT_SECRET e CSRF_SECRET aleatórios. Preencha ANTHROPIC_API_KEY para usar o chat.");
}

import type { Express } from "express";
import mongoose from "mongoose";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { connectDatabase } from "../src/config/database.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { userRepository } from "../src/modules/users/user.repository.js";

export const ALLOWED_ORIGIN = "http://localhost:5173";
export const PASSWORD = "Senha@12345";

/** Conecta ao replica set de teste e limpa as coleções antes de cada teste. */
export function useTestDatabase(): void {
  beforeAll(async () => {
    await connectDatabase(process.env.MONGODB_URI ?? "");
  });
  beforeEach(async () => {
    const collections = await mongoose.connection.db?.collections();
    await Promise.all((collections ?? []).map((collection) => collection.deleteMany({})));
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
}

/**
 * Simula um navegador: guarda cookies, envia Origin permitido e o token CSRF.
 * (O cookie Secure é enviado manualmente porque o supertest usa HTTP.)
 */
export class TestClient {
  private readonly cookies = new Map<string, string>();
  csrfToken = "";

  constructor(private readonly app: Express) {}

  static async create(app: Express): Promise<TestClient> {
    const client = new TestClient(app);
    const response = await client.get("/api/auth/csrf-token");
    client.csrfToken = response.body.csrfToken;
    return client;
  }

  get cookieHeader(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  getCookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  setCookie(name: string, value: string): void {
    this.cookies.set(name, value);
  }

  private store(response: Response): Response {
    const header = response.headers["set-cookie"];
    const setCookies = Array.isArray(header) ? header : header ? [header] : [];
    for (const cookie of setCookies) {
      const [pair = ""] = cookie.split(";");
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      const value = pair.slice(separator + 1);
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    return response;
  }

  async get(url: string): Promise<Response> {
    return this.store(await request(this.app).get(url).set("Cookie", this.cookieHeader));
  }

  async send(method: "post" | "patch" | "delete", url: string, body?: object): Promise<Response> {
    const agent = request(this.app);
    const pending = agent[method](url)
      .set("Origin", ALLOWED_ORIGIN)
      .set("X-CSRF-Token", this.csrfToken)
      .set("Cookie", this.cookieHeader);
    return this.store(await (body === undefined ? pending : pending.send(body)));
  }
}

export interface RegisteredAdmin {
  client: TestClient;
  companyId: string;
  userId: string;
  email: string;
}

export async function registerAdmin(app: Express, label: string): Promise<RegisteredAdmin> {
  const client = await TestClient.create(app);
  const email = `admin@${label}.test`;
  const response = await client.send("post", "/api/auth/register", {
    companyName: `Company ${label}`,
    name: `Admin ${label}`,
    email,
    password: PASSWORD,
  });
  if (response.status !== 201) throw new Error(`register failed: ${response.status}`);
  return { client, companyId: response.body.user.company.id, userId: response.body.user.id, email };
}

/** Cria um usuário comum (não existe endpoint para isso, de propósito) e faz login. */
export async function createRegularUser(app: Express, companyId: string, label: string): Promise<TestClient> {
  const email = `user@${label}.test`;
  const passwordHash = await hashPassword(PASSWORD);
  await mongoose.connection.transaction((session) =>
    userRepository.create(companyId, { name: `User ${label}`, email, passwordHash, role: "user" }, session),
  );
  const client = await TestClient.create(app);
  const response = await client.send("post", "/api/auth/login", { email, password: PASSWORD });
  if (response.status !== 204) throw new Error(`login failed: ${response.status}`);
  return client;
}

export const sampleProduct = {
  name: "Caneta Azul",
  description: "Caneta esferográfica",
  category: "Papelaria",
  priceInCents: 350,
  stock: 100,
};

/** Limites altos para que os testes funcionais não esbarrem no rate limiting. */
export const relaxedRateLimits = {
  windowMs: 60_000,
  globalMax: 10_000,
  loginMax: 10_000,
  registerMax: 10_000,
  chatWindowMs: 60_000,
  chatMax: 10_000,
};

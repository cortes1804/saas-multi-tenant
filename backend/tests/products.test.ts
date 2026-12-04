import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { ProductModel } from "../src/modules/products/product.model.js";
import {
  type RegisteredAdmin,
  type TestClient,
  createRegularUser,
  registerAdmin,
  relaxedRateLimits,
  sampleProduct,
  useTestDatabase,
} from "./helpers.js";

useTestDatabase();
const app = createApp({ rateLimitConfig: relaxedRateLimits });

let companyA: RegisteredAdmin;
let companyB: RegisteredAdmin;
let userA: TestClient;

async function createProduct(admin: TestClient, overrides: Record<string, unknown> = {}) {
  const response = await admin.send("post", "/api/products", { ...sampleProduct, ...overrides });
  expect(response.status).toBe(201);
  return response.body as { id: string; name: string };
}

beforeEach(async () => {
  companyA = await registerAdmin(app, "a");
  companyB = await registerAdmin(app, "b");
  userA = await createRegularUser(app, companyA.companyId, "a");
});

describe("admin CRUD", () => {
  it("creates, reads, updates and deletes a product, never exposing internal fields", async () => {
    const created = await createProduct(companyA.client);
    expect(created).not.toHaveProperty("companyId");
    expect(created).not.toHaveProperty("_id");

    const fetched = await companyA.client.get(`/api/products/${created.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body).toMatchObject({ ...sampleProduct, id: created.id });

    const updated = await companyA.client.send("patch", `/api/products/${created.id}`, { priceInCents: 499 });
    expect(updated.status).toBe(200);
    expect(updated.body.priceInCents).toBe(499);

    expect((await companyA.client.send("delete", `/api/products/${created.id}`)).status).toBe(204);
    expect((await companyA.client.get(`/api/products/${created.id}`)).status).toBe(404);
  });

  it("stores the product in the authenticated tenant", async () => {
    const created = await createProduct(companyA.client);
    const stored = await ProductModel.findById(created.id).lean();
    expect(stored?.companyId.toString()).toBe(companyA.companyId);
  });

  it("paginates with a server-enforced maximum limit", async () => {
    for (let index = 0; index < 3; index++) await createProduct(companyA.client, { name: `P${index}` });
    const page = await companyA.client.get("/api/products?page=2&limit=2");
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
    expect(page.body.items).toHaveLength(1);
    expect((await companyA.client.get("/api/products?limit=51")).status).toBe(400);
  });

  it("searches case-insensitively and treats regex metacharacters literally", async () => {
    await createProduct(companyA.client, { name: "Caderno Universitário" });
    await createProduct(companyA.client, { name: "Lápis (HB)" });
    const byTerm = await companyA.client.get("/api/products?search=caderno");
    expect(byTerm.body.items.map((product: { name: string }) => product.name)).toEqual(["Caderno Universitário"]);
    const literal = await companyA.client.get(`/api/products?search=${encodeURIComponent("(HB)")}`);
    expect(literal.body.total).toBe(1);
    const wildcard = await companyA.client.get(`/api/products?search=${encodeURIComponent(".*")}`);
    expect(wildcard.body.total).toBe(0);
  });
});

describe("input validation", () => {
  it.each([["companyId"], ["_id"], ["role"], ["createdAt"]])("rejects %s in the create body with 400", async (field) => {
    const response = await companyA.client.send("post", "/api/products", {
      ...sampleProduct,
      [field]: companyB.companyId,
    });
    expect(response.status).toBe(400);
    expect(await ProductModel.countDocuments()).toBe(0);
  });

  it("rejects companyId in the update body with 400 and keeps the tenant unchanged", async () => {
    const created = await createProduct(companyA.client);
    const response = await companyA.client.send("patch", `/api/products/${created.id}`, {
      companyId: companyB.companyId,
    });
    expect(response.status).toBe(400);
    const stored = await ProductModel.findById(created.id).lean();
    expect(stored?.companyId.toString()).toBe(companyA.companyId);
  });

  it("rejects an empty update, invalid types and invalid ObjectId with 400 (never 500)", async () => {
    const created = await createProduct(companyA.client);
    expect((await companyA.client.send("patch", `/api/products/${created.id}`, {})).status).toBe(400);
    expect((await companyA.client.send("post", "/api/products", { ...sampleProduct, priceInCents: 1.5 })).status).toBe(400);
    expect((await companyA.client.get("/api/products/not-an-id")).status).toBe(400);
    expect((await companyA.client.get("/api/products/aaaaaaaaaaaa")).status).toBe(400);
  });

  it("rejects query operators and unknown query parameters (NoSQL injection) with 400", async () => {
    expect((await companyA.client.get("/api/products?search[$ne]=x")).status).toBe(400);
    expect((await companyA.client.get("/api/products?companyId=" + companyB.companyId)).status).toBe(400);
  });

  it("returns 400 for malformed JSON", async () => {
    const response = await companyA.client.send("post", "/api/products");
    expect(response.status).toBe(400);
  });
});

describe("authorization by role", () => {
  it("allows a regular user to list and view products", async () => {
    const created = await createProduct(companyA.client);
    expect((await userA.get("/api/products")).body.total).toBe(1);
    expect((await userA.get(`/api/products/${created.id}`)).status).toBe(200);
  });

  it("forbids a regular user from creating, updating or deleting products (403)", async () => {
    const created = await createProduct(companyA.client);
    expect((await userA.send("post", "/api/products", sampleProduct)).status).toBe(403);
    expect((await userA.send("patch", `/api/products/${created.id}`, { stock: 0 })).status).toBe(403);
    expect((await userA.send("delete", `/api/products/${created.id}`)).status).toBe(403);
    const stored = await ProductModel.findById(created.id).lean();
    expect(stored?.stock).toBe(sampleProduct.stock);
  });

  it("requires authentication (401)", async () => {
    const { TestClient } = await import("./helpers.js");
    const anonymous = await TestClient.create(app);
    expect((await anonymous.get("/api/products")).status).toBe(401);
    expect((await anonymous.send("post", "/api/products", sampleProduct)).status).toBe(401);
  });
});

describe("tenant isolation", () => {
  it("lists only products of the authenticated company", async () => {
    await createProduct(companyA.client, { name: "Produto A" });
    await createProduct(companyB.client, { name: "Produto B" });
    const list = await companyA.client.get("/api/products");
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].name).toBe("Produto A");
  });

  it("company A cannot read, update or delete a product of company B (404)", async () => {
    const productB = await createProduct(companyB.client, { name: "Segredo B" });

    const read = await companyA.client.get(`/api/products/${productB.id}`);
    const update = await companyA.client.send("patch", `/api/products/${productB.id}`, { name: "Hacked" });
    const remove = await companyA.client.send("delete", `/api/products/${productB.id}`);
    const userRead = await userA.get(`/api/products/${productB.id}`);

    for (const response of [read, update, remove, userRead]) {
      expect(response.status).toBe(404);
      expect(JSON.stringify(response.body)).not.toContain("Segredo B");
    }
    const stored = await ProductModel.findById(productB.id).lean();
    expect(stored?.name).toBe("Segredo B");
  });

  it("a cross-tenant 404 is indistinguishable from a non-existent product", async () => {
    const productB = await createProduct(companyB.client);
    const crossTenant = await companyA.client.get(`/api/products/${productB.id}`);
    const missing = await companyA.client.get("/api/products/507f1f77bcf86cd799439011");
    expect(crossTenant.body).toEqual(missing.body);
  });
});

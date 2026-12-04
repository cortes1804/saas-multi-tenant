import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { CompanyModel } from "../src/modules/companies/company.model.js";
import { UserModel } from "../src/modules/users/user.model.js";
import { ALLOWED_ORIGIN, PASSWORD, TestClient, registerAdmin, relaxedRateLimits, useTestDatabase } from "./helpers.js";

useTestDatabase();
const app = createApp({ rateLimitConfig: relaxedRateLimits });
const JWT_SECRET = process.env.JWT_SECRET ?? "";

function registerBody(overrides: Record<string, unknown> = {}) {
  return { companyName: "Acme", name: "Alice", email: "Alice@Acme.test ", password: PASSWORD, ...overrides };
}

describe("POST /api/auth/register", () => {
  it("creates a new company and its first admin, with a secure session cookie and no token in the body", async () => {
    const client = await TestClient.create(app);
    const response = await client.send("post", "/api/auth/register", registerBody());

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({ email: "alice@acme.test", role: "admin", company: { name: "Acme" } });
    expect(JSON.stringify(response.body)).not.toMatch(/token|password/i);

    const sessionCookie = [response.headers["set-cookie"]].flat().find((cookie) => cookie?.startsWith("session="));
    expect(sessionCookie).toMatch(/HttpOnly/);
    expect(sessionCookie).toMatch(/Secure/);
    expect(sessionCookie).toMatch(/SameSite=Strict/);

    const stored = await UserModel.findOne({ email: "alice@acme.test" }).lean();
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it.each([["companyId"], ["role"], ["_id"]])("rejects the unknown field %s with 400", async (field) => {
    const client = await TestClient.create(app);
    const response = await client.send("post", "/api/auth/register", registerBody({ [field]: "507f1f77bcf86cd799439011" }));
    expect(response.status).toBe(400);
    expect(await CompanyModel.countDocuments()).toBe(0);
  });

  it("never joins an existing company: same company name creates a separate tenant", async () => {
    const first = await registerAdmin(app, "one");
    const client = await TestClient.create(app);
    const response = await client.send(
      "post",
      "/api/auth/register",
      registerBody({ companyName: "Company one", email: "other@one.test" }),
    );
    expect(response.status).toBe(201);
    expect(response.body.user.company.id).not.toBe(first.companyId);
    expect(response.body.user.role).toBe("admin");
  });

  it("returns 409 for a duplicate e-mail without echoing it, and leaves no orphan company (transaction)", async () => {
    await registerAdmin(app, "dup");
    const client = await TestClient.create(app);
    const response = await client.send(
      "post",
      "/api/auth/register",
      registerBody({ companyName: "Orphan Inc", email: "ADMIN@dup.test" }),
    );
    expect(response.status).toBe(409);
    expect(JSON.stringify(response.body)).not.toContain("dup.test");
    expect(await CompanyModel.countDocuments({ name: "Orphan Inc" })).toBe(0);
  });

  it("rejects weak or malformed input with 400", async () => {
    const client = await TestClient.create(app);
    const response = await client.send("post", "/api/auth/register", registerBody({ email: "nope", password: "123" }));
    expect(response.status).toBe(400);
    expect(response.body.error.issues.map((issue: { path: string }) => issue.path)).toEqual(
      expect.arrayContaining(["email", "password"]),
    );
  });
});

describe("POST /api/auth/login and GET /api/auth/me", () => {
  it("logs in and loads the profile from the database", async () => {
    const { email } = await registerAdmin(app, "login");
    const client = await TestClient.create(app);
    const login = await client.send("post", "/api/auth/login", { email, password: PASSWORD });
    expect(login.status).toBe(204);

    const me = await client.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ email, role: "admin" });
  });

  it("returns the same 401 for unknown e-mail and wrong password", async () => {
    const { email } = await registerAdmin(app, "wrong");
    const client = await TestClient.create(app);
    const wrongPassword = await client.send("post", "/api/auth/login", { email, password: "incorrect-pass" });
    const unknownEmail = await client.send("post", "/api/auth/login", { email: "ghost@x.test", password: PASSWORD });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it("rejects operator objects in credentials (NoSQL injection) with 400", async () => {
    const client = await TestClient.create(app);
    const response = await client.send("post", "/api/auth/login", { email: { $ne: null }, password: { $ne: null } });
    expect(response.status).toBe(400);
  });

  it("logout clears the session", async () => {
    const { client } = await registerAdmin(app, "logout");
    expect((await client.send("post", "/api/auth/logout")).status).toBe(204);
    expect((await client.get("/api/auth/me")).status).toBe(401);
  });
});

describe("session token validation (401)", () => {
  async function meWithToken(token?: string) {
    const pending = request(app).get("/api/auth/me");
    return token === undefined ? pending : pending.set("Cookie", `session=${token}`);
  }

  it("missing token", async () => {
    expect((await meWithToken()).status).toBe(401);
  });

  it("garbage token", async () => {
    expect((await meWithToken("not-a-jwt")).status).toBe(401);
  });

  it("token signed with another secret", async () => {
    const { userId } = await registerAdmin(app, "sig");
    const token = jwt.sign({}, "another-secret-another-secret-another-secret", { subject: userId, expiresIn: 3600 });
    expect((await meWithToken(token)).status).toBe(401);
  });

  it("expired token", async () => {
    const { userId } = await registerAdmin(app, "exp");
    const token = jwt.sign({ iat: Math.floor(Date.now() / 1000) - 7200 }, JWT_SECRET, {
      subject: userId,
      expiresIn: 3600,
    });
    expect((await meWithToken(token)).status).toBe(401);
  });

  it("token with a non-allowed algorithm (HS512) or alg=none", async () => {
    const { userId } = await registerAdmin(app, "alg");
    const hs512 = jwt.sign({}, JWT_SECRET, { subject: userId, expiresIn: 3600, algorithm: "HS512" });
    const none = jwt.sign({}, "", { subject: userId, expiresIn: 3600, algorithm: "none" });
    expect((await meWithToken(hs512)).status).toBe(401);
    expect((await meWithToken(none)).status).toBe(401);
  });

  it("valid token of a user that no longer exists", async () => {
    const { userId } = await registerAdmin(app, "gone");
    const token = jwt.sign({}, JWT_SECRET, { subject: userId, expiresIn: 3600 });
    await UserModel.deleteOne({ _id: userId });
    expect((await meWithToken(token)).status).toBe(401);
  });

  it("ignores role/companyId claims injected in the token (they come from the database)", async () => {
    const victim = await registerAdmin(app, "victim");
    const attacker = await registerAdmin(app, "attacker");
    const token = jwt.sign({ companyId: victim.companyId, role: "admin" }, JWT_SECRET, {
      subject: attacker.userId,
      expiresIn: 3600,
    });
    const me = await meWithToken(token);
    expect(me.status).toBe(200);
    expect(me.body.user.company.id).toBe(attacker.companyId);
  });
});

describe("CSRF and Origin protection", () => {
  const body = registerBody();

  it("rejects state-changing requests without the CSRF header (403)", async () => {
    const client = await TestClient.create(app);
    const response = await request(app)
      .post("/api/auth/register")
      .set("Origin", ALLOWED_ORIGIN)
      .set("Cookie", client.cookieHeader)
      .send(body);
    expect(response.status).toBe(403);
  });

  it("rejects a header that does not match the cookie (403)", async () => {
    const client = await TestClient.create(app);
    const other = await TestClient.create(app);
    client.csrfToken = other.csrfToken;
    const response = await client.send("post", "/api/auth/register", body);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_INVALID");
  });

  it("rejects a forged token that matches the cookie but has an invalid signature (403)", async () => {
    const client = await TestClient.create(app);
    client.csrfToken = "forged-nonce.forged-signature";
    client.setCookie("csrf_token", "forged-nonce.forged-signature");
    expect((await client.send("post", "/api/auth/register", body)).status).toBe(403);
  });

  it("rejects missing or foreign Origin even with a valid token (403)", async () => {
    const client = await TestClient.create(app);
    const base = () =>
      request(app).post("/api/auth/register").set("X-CSRF-Token", client.csrfToken).set("Cookie", client.cookieHeader);
    expect((await base().send(body)).status).toBe(403);
    expect((await base().set("Origin", "https://evil.example").send(body)).status).toBe(403);
  });
});

describe("rate limiting", () => {
  it("blocks brute force on login with 429 using the real limits", async () => {
    const strictApp = createApp();
    const client = await TestClient.create(strictApp);
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt++) {
      const response = await client.send("post", "/api/auth/login", { email: "x@y.test", password: "whatever" });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

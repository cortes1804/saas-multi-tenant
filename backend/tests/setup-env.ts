import { inject } from "vitest";

// Variáveis definidas antes de qualquer import de src/config/env.ts.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = inject("mongoUri");
process.env.JWT_SECRET = "test-jwt-secret-with-at-least-32-characters!!";
process.env.CSRF_SECRET = "test-csrf-secret-with-at-least-32-characters!";
process.env.ALLOWED_ORIGINS = "http://localhost:5173";
process.env.ANTHROPIC_API_KEY = "";

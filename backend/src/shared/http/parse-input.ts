import type { z } from "zod";
import { ValidationError } from "../errors/app-error.js";

/**
 * Valida uma entrada não confiável (body, params ou query) contra um schema estrito.
 * Retorna o dado tipado ou lança ValidationError (400) com caminho e motivo, sem ecoar valores.
 */
export function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.infer<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(
      result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.code === "unrecognized_keys" ? `Unknown field(s): ${issue.keys.join(", ")}` : issue.message,
      })),
    );
  }
  return result.data;
}

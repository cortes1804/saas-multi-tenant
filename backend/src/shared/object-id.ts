import { z } from "zod";

// mongoose.isValidObjectId aceita qualquer string de 12 caracteres; exigimos 24 hexadecimais.
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

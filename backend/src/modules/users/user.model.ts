import { Schema, model, type InferSchemaType } from "mongoose";

export const USER_ROLES = ["admin", "user"] as const;

const userSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    // Normalizado (trim + minúsculas) e único globalmente pelo índice abaixo.
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: USER_ROLES, required: true },
  },
  { timestamps: true, strict: "throw" },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ companyId: 1, createdAt: -1 });

export type UserDocument = InferSchemaType<typeof userSchema>;
export const UserModel = model("User", userSchema);

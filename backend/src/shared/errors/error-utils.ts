const MONGO_DUPLICATE_KEY_CODE = 11000;

export interface SafeErrorLog {
  errorName: string;
  errorCode?: string | number;
}

/** Extrai somente nome e código do erro: mensagens podem conter dados sensíveis (ex.: E11000). */
export function toSafeErrorLog(error: unknown): SafeErrorLog {
  if (!(error instanceof Error)) {
    return { errorName: "NonErrorThrown" };
  }
  const code =
    "code" in error && (typeof error.code === "string" || typeof error.code === "number")
      ? error.code
      : undefined;
  return code === undefined ? { errorName: error.name } : { errorName: error.name, errorCode: code };
}

export function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === MONGO_DUPLICATE_KEY_CODE;
}

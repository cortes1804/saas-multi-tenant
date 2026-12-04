/** Escapa metacaracteres para que o termo seja tratado literalmente em $regex. */
export function escapeRegex(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

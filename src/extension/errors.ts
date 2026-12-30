export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function detailOf(error: unknown): string {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause ? `${messageOf(error)}\n${messageOf(cause)}` : messageOf(error);
}

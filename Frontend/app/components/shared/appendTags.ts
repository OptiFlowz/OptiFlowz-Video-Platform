export function appendTags(existing: string[], input: string): string[] {
  const seen = new Set(existing);
  const additions: string[] = [];

  for (const part of input.split(",")) {
    const tag = part.trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      additions.push(tag);
    }
  }

  return additions.length ? [...existing, ...additions] : existing;
}

/** Après normalisation : un mot court ou une lettre (ex. « à », « y ») compte comme friction. */
export const MIN_FRICTION_TEXT_LEN = 1;

export function normalizeSelection(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function excerpt(text: string, max = 160): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max)}…`;
}

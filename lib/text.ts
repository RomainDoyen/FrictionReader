/** Après normalisation : un mot court ou une lettre (ex. « à », « y ») compte comme friction. */
export const MIN_FRICTION_TEXT_LEN = 1;

export function normalizeSelection(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

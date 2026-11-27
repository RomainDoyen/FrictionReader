export const DISABLED_SITES_KEY = 'disabledSites';

export function normalizeSites(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : [];
}

export async function readDisabledSites(): Promise<string[]> {
  const r = await browser.storage.local.get(DISABLED_SITES_KEY);
  return normalizeSites(r[DISABLED_SITES_KEY]);
}

export async function setSiteEnabled(host: string, enabled: boolean): Promise<void> {
  const sites = new Set(await readDisabledSites());
  if (enabled) sites.delete(host);
  else sites.add(host);
  await browser.storage.local.set({ [DISABLED_SITES_KEY]: [...sites].sort() });
}

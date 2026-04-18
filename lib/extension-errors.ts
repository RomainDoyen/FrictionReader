/** Après rechargement de l’extension, l’ancien script de page ne peut plus parler au service worker. */
export function isExtensionContextInvalidated(err: unknown): boolean {
  const s = err instanceof Error ? err.message : String(err);
  return s.includes('Extension context invalidated');
}

export const CONTEXT_INVALIDATED_HINT =
  'Extension rechargée : actualisez la page (F5) pour continuer.';

export type ExtensionSendResult<T> = T | 'invalidated';

export async function sendExtensionMessage<T>(msg: unknown): Promise<ExtensionSendResult<T>> {
  try {
    return (await browser.runtime.sendMessage(msg)) as T;
  } catch (e) {
    if (isExtensionContextInvalidated(e)) {
      return 'invalidated';
    }
    throw e;
  }
}

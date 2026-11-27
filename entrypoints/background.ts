import type { ExtensionMessage, FrictionEntry } from '@/lib/types';
import { explainPassage, listModels } from '@/lib/ai';
import { AI_PRESETS, isAiProvider, modelFor, readAiSettings } from '@/lib/ai-presets';
import { MIN_FRICTION_TEXT_LEN, normalizeSelection } from '@/lib/text';

const STORAGE_KEY = 'frictions';

async function loadFrictions(): Promise<FrictionEntry[]> {
  const res = await browser.storage.local.get(STORAGE_KEY);
  const raw = res[STORAGE_KEY];
  return Array.isArray(raw) ? raw : [];
}

async function saveFrictions(items: FrictionEntry[]): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEY]: items });
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener(
    (message: ExtensionMessage, _sender, sendResponse: (r: unknown) => void) => {
      void (async () => {
        try {
          if (message.type === 'GET_FRICTIONS') {
            const items = await loadFrictions();
            sendResponse({ ok: true, items });
            return;
          }
          if (message.type === 'CLEAR_FRICTIONS') {
            await saveFrictions([]);
            sendResponse({ ok: true });
            return;
          }
          if (message.type === 'ADD_FRICTION') {
            const payload = message.payload;
            const text = normalizeSelection(payload.text);
            if (text.length < MIN_FRICTION_TEXT_LEN) {
              sendResponse({ ok: false, reason: 'too_short' });
              return;
            }
            const items = await loadFrictions();
            const now = Date.now();
            const match = items.find(
              (e) => e.url === payload.url && normalizeSelection(e.text) === text,
            );
            if (match) {
              match.score += 1;
              match.updatedAt = now;
              match.text = text;
              match.pageTitle = payload.pageTitle;
              await saveFrictions(items);
              sendResponse({ ok: true, entry: match, duplicate: true });
              return;
            }
            const entry: FrictionEntry = {
              id: makeId(),
              text,
              url: payload.url,
              pageTitle: payload.pageTitle,
              score: 1,
              createdAt: now,
              updatedAt: now,
            };
            items.unshift(entry);
            await saveFrictions(items);
            sendResponse({ ok: true, entry, duplicate: false });
            return;
          }
          if (message.type === 'DELETE_FRICTION') {
            const { frictionId } = message.payload;
            const items = await loadFrictions();
            const next = items.filter((e) => e.id !== frictionId);
            if (next.length === items.length) {
              sendResponse({ ok: false, reason: 'not_found' });
              return;
            }
            await saveFrictions(next);
            sendResponse({ ok: true });
            return;
          }
          if (message.type === 'EXPLAIN_FRICTION') {
            const { frictionId } = message.payload;
            const settings = await readAiSettings();
            const { provider } = settings;
            const { label } = AI_PRESETS[provider];
            const apiKey = settings.keys[provider];
            if (!apiKey) {
              sendResponse({
                ok: false,
                reason: 'no_api_key',
                detail: `Clé API ${label} absente. Ouvrez l’extension (icône dans la barre) et renseignez-la dans « Intelligence artificielle ».`,
              });
              return;
            }
            const model = modelFor(settings);
            const items = await loadFrictions();
            const entry = items.find((e) => e.id === frictionId);
            if (!entry) {
              sendResponse({ ok: false, reason: 'not_found' });
              return;
            }
            try {
              const explanation = await explainPassage({
                provider,
                apiKey,
                model,
                pageTitle: entry.pageTitle,
                pageUrl: entry.url,
                passage: entry.text,
              });
              entry.explanation = explanation;
              entry.explanationBy = `${label} · ${model}`;
              entry.updatedAt = Date.now();
              await saveFrictions(items);
              sendResponse({ ok: true, explanation });
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              sendResponse({ ok: false, reason: 'ai_error', detail: `${label} : ${msg}` });
            }
            return;
          }
          if (message.type === 'LIST_MODELS') {
            const { provider, apiKey } = message.payload;
            if (!isAiProvider(provider)) {
              sendResponse({ ok: false, reason: 'unknown_provider' });
              return;
            }
            try {
              const models = await listModels(provider, apiKey.trim());
              sendResponse({ ok: true, models });
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              sendResponse({ ok: false, reason: 'ai_error', detail: msg });
            }
            return;
          }
          sendResponse({ ok: false, reason: 'unknown_message' });
        } catch (e) {
          console.error('[friction-reader]', e);
          sendResponse({ ok: false, reason: 'error' });
        }
      })();
      return true;
    },
  );
});

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import type { FrictionEntry } from '@/lib/types';
import { CONTEXT_INVALIDATED_HINT, sendExtensionMessage } from '@/lib/extension-errors';
import { excerpt, MIN_FRICTION_TEXT_LEN, normalizeSelection } from '@/lib/text';

const panelOpen = ref(false);
const items = ref<FrictionEntry[]>([]);
const lastError = ref<string | null>(null);
const explainLoadingId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const explainErrors = reactive<Record<string, string>>({});
const launcherIconUrl = ref('');
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastPointerCaptureAt = 0;

/**
 * Clics sur le lanceur / le panneau (shadow) : on ne lance pas la capture de sélection.
 * Sinon, après le relâchement, `captureSelection` met `panelOpen` à `true` puis le `click`
 * sur le bouton fait `!panelOpen` → le panneau repasse fermé (il fallait « désélectionner »
 * pour que seul le toggle compte).
 */
function isEventFromFrictionReaderUI(event: Event): boolean {
  return event
    .composedPath()
    .some(
      (n) => n instanceof Element && (n.id === 'friction-reader-host' || n.getAttribute('data-friction-reader') === 'root')
    );
}

/** Après clic / relâchement : la sélection est fiable (surtout pour 1 caractère). `selectionchange` seul + long debounce la manque souvent. */
function captureSelectionAfterPointer(event: Event) {
  if (isEventFromFrictionReaderUI(event)) return;
  const t = Date.now();
  if (t - lastPointerCaptureAt < 45) return;
  lastPointerCaptureAt = t;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = null;
  requestAnimationFrame(() => {
    void captureSelection();
  });
}

const sortedItems = computed(() =>
  [...items.value].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12),
);

async function refreshList() {
  const res = await sendExtensionMessage<{ ok: boolean; items?: FrictionEntry[] }>({
    type: 'GET_FRICTIONS',
  });
  if (res === 'invalidated') {
    lastError.value = CONTEXT_INVALIDATED_HINT;
    return;
  }
  if (res?.ok && Array.isArray(res.items)) {
    items.value = res.items;
  }
}

function scheduleSelectionCapture() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => void captureSelection(), 60);
}

/** Sélection au clavier (Shift+flèches, etc.) */
function onKeyUpSelection(e: KeyboardEvent) {
  const k = e.key;
  if (k === 'Shift' || k.startsWith('Arrow') || k === 'Home' || k === 'End' || k === 'PageUp' || k === 'PageDown') {
    scheduleSelectionCapture();
  }
}

async function captureSelection() {
  const sel = document.getSelection()?.toString() ?? '';
  const text = normalizeSelection(sel);
  if (text.length < MIN_FRICTION_TEXT_LEN) return;

  lastError.value = null;
  const res = await sendExtensionMessage<{ ok: boolean; reason?: string }>({
    type: 'ADD_FRICTION',
    payload: {
      text,
      url: location.href,
      pageTitle: document.title || location.hostname,
    },
  });
  if (res === 'invalidated') {
    lastError.value = CONTEXT_INVALIDATED_HINT;
    return;
  }

  if (!res?.ok) {
    if (res?.reason === 'too_short') return;
    lastError.value = 'Enregistrement impossible pour le moment.';
    return;
  }
  await refreshList();
  panelOpen.value = true;
}

async function deleteFriction(item: FrictionEntry) {
  if (deletingId.value) return;
  deletingId.value = item.id;
  lastError.value = null;
  const res = await sendExtensionMessage<{ ok: boolean; reason?: string }>({
    type: 'DELETE_FRICTION',
    payload: { frictionId: item.id },
  });
  deletingId.value = null;
  if (res === 'invalidated') {
    lastError.value = CONTEXT_INVALIDATED_HINT;
    return;
  }
  if (!res?.ok) {
    if (res?.reason === 'not_found') {
      await refreshList();
      return;
    }
    lastError.value = 'Suppression impossible pour le moment.';
    return;
  }
  delete explainErrors[item.id];
  await refreshList();
}

async function requestExplain(item: FrictionEntry, regenerate = false) {
  if (explainLoadingId.value) return;
  if (item.explanation && !regenerate) return;

  delete explainErrors[item.id];
  explainLoadingId.value = item.id;

  const res = await sendExtensionMessage<{
    ok: boolean;
    reason?: string;
    detail?: string;
    explanation?: string;
  }>({
    type: 'EXPLAIN_FRICTION',
    payload: { frictionId: item.id },
  });

  explainLoadingId.value = null;

  if (res === 'invalidated') {
    explainErrors[item.id] = CONTEXT_INVALIDATED_HINT;
    return;
  }

  if (res?.ok && res.explanation) {
    await refreshList();
    return;
  }

  if (res?.reason === 'no_api_key') {
    explainErrors[item.id] =
      'Clé API Mistral absente. Ouvrez l’extension (icône dans la barre) et renseignez la clé dans « Mistral ».';
    return;
  }

  explainErrors[item.id] =
    res?.detail ||
    (res?.reason === 'mistral_error' ? 'Erreur Mistral.' : 'Impossible de générer l’explication.');
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    panelOpen.value = false;
  }
}

onMounted(() => {
  launcherIconUrl.value = browser.runtime.getURL('/icon/128.png');
  document.addEventListener('selectionchange', scheduleSelectionCapture);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUpSelection);
  document.addEventListener('pointerup', captureSelectionAfterPointer, true);
  void refreshList();
});

onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', scheduleSelectionCapture);
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('keyup', onKeyUpSelection);
  document.removeEventListener('pointerup', captureSelectionAfterPointer, true);
  if (debounceTimer) clearTimeout(debounceTimer);
});
</script>

<template>
  <div class="fr-shell">
    <button
      type="button"
      class="fr-launcher"
      :aria-expanded="panelOpen"
      aria-controls="friction-panel"
      title="Ouvrir Friction Reader"
      @click="panelOpen = !panelOpen"
    >
      <img
        v-if="launcherIconUrl"
        class="fr-launcher__img"
        :src="launcherIconUrl"
        alt=""
        width="28"
        height="28"
        decoding="async"
      />
    </button>

    <section
      v-show="panelOpen"
      id="friction-panel"
      class="fr-panel"
      role="region"
      aria-label="Friction Reader"
    >
      <header class="fr-panel__header">
        <h2 class="fr-panel__title">Friction</h2>
        <div class="fr-panel__actions">
          <button
            type="button"
            class="fr-icon-btn"
            title="Rafraîchir"
            aria-label="Rafraîchir la liste"
            @click="refreshList"
          >
            ↻
          </button>
          <button
            type="button"
            class="fr-icon-btn"
            title="Fermer"
            aria-label="Fermer le panneau"
            @click="panelOpen = false"
          >
            ×
          </button>
        </div>
      </header>

      <div class="fr-panel__body">
        <p class="fr-hint">
          Surlignez un mot ou un passage difficile : c’est enregistré automatiquement. Ouvrez « Explication » puis
          lancez Mistral (clé dans le popup de l’extension).
        </p>
        <p v-if="lastError" class="fr-hint" style="color: #b91c1c">{{ lastError }}</p>

        <article v-for="item in sortedItems" :key="item.id" class="fr-card">
          <div class="fr-card__row">
            <p class="fr-quote">{{ excerpt(item.text) }}</p>
            <div class="fr-card__side">
              <span class="fr-badge" :title="'Friction × ' + item.score">×{{ item.score }}</span>
              <button
                type="button"
                class="fr-icon-btn fr-icon-btn--danger"
                title="Supprimer cet enregistrement"
                :aria-label="'Supprimer : ' + excerpt(item.text, 40)"
                :disabled="deletingId === item.id"
                @click.stop="deleteFriction(item)"
              >
                Suppr.
              </button>
            </div>
          </div>
          <details>
            <summary>Explication</summary>
            <div class="fr-details">
              <template v-if="item.explanation">
                <p class="fr-explain-body">{{ item.explanation }}</p>
                <div class="fr-explain-actions">
                  <button
                    type="button"
                    class="fr-btn fr-btn--primary"
                    :disabled="explainLoadingId === item.id"
                    @click="requestExplain(item, true)"
                  >
                    Régénérer
                  </button>
                </div>
              </template>
              <template v-else>
                <p class="fr-hint" style="margin: 0">
                  Obtenez une définition courte et des repères pour poursuivre la lecture.
                </p>
                <div class="fr-explain-actions">
                  <button
                    type="button"
                    class="fr-btn fr-btn--primary"
                    :disabled="explainLoadingId === item.id"
                    @click="requestExplain(item, false)"
                  >
                    Expliquer avec Mistral
                  </button>
                </div>
              </template>
              <p v-if="explainLoadingId === item.id" class="fr-hint" style="margin-top: 8px">Génération en cours…</p>
              <p v-if="explainErrors[item.id]" class="fr-explain-err">{{ explainErrors[item.id] }}</p>
            </div>
          </details>
        </article>

        <p v-if="sortedItems.length === 0" class="fr-hint">Aucune friction sur cette page pour l’instant.</p>
      </div>
    </section>
  </div>
</template>

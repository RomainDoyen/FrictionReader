<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import type { FrictionEntry } from '@/lib/types';
import { AI_PRESETS, AI_SETTINGS_KEY, DEFAULT_AI_PROVIDER, normalizeAiSettings, readAiSettings } from '@/lib/ai-presets';
import { CONTEXT_INVALIDATED_HINT, sendExtensionMessage } from '@/lib/extension-errors';
import { DISABLED_SITES_KEY, normalizeSites, readDisabledSites, setSiteEnabled } from '@/lib/sites';
import { MIN_FRICTION_TEXT_LEN, normalizeSelection } from '@/lib/text';
import { Icon } from '@/lib/ui/icon';
import { vTooltip } from '@/lib/ui/tooltip';

const siteHost = location.hostname;
const panelOpen = ref(false);
const siteEnabled = ref(true);
const togglingSite = ref(false);
const aiLabel = ref(AI_PRESETS[DEFAULT_AI_PROVIDER].label);
const items = ref<FrictionEntry[]>([]);
const lastError = ref<string | null>(null);
const explainLoadingId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const explainErrors = reactive<Record<string, string>>({});
const launcherIconUrl = ref('');
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastPointerCaptureAt = 0;
/** Texte déjà compté pour la sélection en cours ; remis à zéro quand la sélection disparaît. */
let capturedText = '';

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
  if (document.getSelection()?.isCollapsed ?? true) capturedText = '';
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
  if (!siteEnabled.value) return;
  const sel = document.getSelection()?.toString() ?? '';
  const text = normalizeSelection(sel);
  if (text.length < MIN_FRICTION_TEXT_LEN || text === capturedText) return;
  capturedText = text;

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

  explainErrors[item.id] = res?.detail || 'Impossible de générer l’explication.';
}

function onStorageChanged(changes: Record<string, { newValue?: unknown }>, area: string) {
  if (area !== 'local') return;
  if (AI_SETTINGS_KEY in changes) {
    aiLabel.value = AI_PRESETS[normalizeAiSettings(changes[AI_SETTINGS_KEY].newValue).provider].label;
  }
  if (DISABLED_SITES_KEY in changes) {
    siteEnabled.value = !normalizeSites(changes[DISABLED_SITES_KEY].newValue).includes(siteHost);
  }
}

async function loadSiteState() {
  try {
    siteEnabled.value = !(await readDisabledSites()).includes(siteHost);
  } catch {
    // Contexte d’extension invalidé : on reste actif.
  }
}

async function toggleSite() {
  if (togglingSite.value) return;
  togglingSite.value = true;
  lastError.value = null;
  try {
    await setSiteEnabled(siteHost, !siteEnabled.value);
  } catch {
    lastError.value = CONTEXT_INVALIDATED_HINT;
  } finally {
    togglingSite.value = false;
  }
}

async function loadAiLabel() {
  try {
    aiLabel.value = AI_PRESETS[(await readAiSettings()).provider].label;
  } catch {
    // Contexte d’extension invalidé : le libellé par défaut suffit.
  }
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
  browser.storage.onChanged.addListener(onStorageChanged);
  void refreshList();
  void loadAiLabel();
  void loadSiteState();
});

onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', scheduleSelectionCapture);
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('keyup', onKeyUpSelection);
  document.removeEventListener('pointerup', captureSelectionAfterPointer, true);
  try {
    browser.storage.onChanged.removeListener(onStorageChanged);
  } catch {
    // Contexte d’extension déjà invalidé.
  }
  if (debounceTimer) clearTimeout(debounceTimer);
});
</script>

<template>
  <div class="fr-shell">
    <div class="fr-dock" :class="{ 'fr-dock--off': !siteEnabled }">
      <button
        type="button"
        class="fr-launcher"
        :aria-expanded="panelOpen"
        aria-controls="friction-panel"
        v-tooltip.left="
          (panelOpen ? 'Fermer Friction Reader' : 'Ouvrir Friction Reader') +
          (siteEnabled ? '' : ' (désactivé sur ce site)')
        "
        @click="panelOpen = !panelOpen"
      >
        <img
          v-if="launcherIconUrl"
          class="fr-launcher__img"
          :src="launcherIconUrl"
          alt=""
          width="42"
          height="42"
          decoding="async"
        />
      </button>
      <button
        type="button"
        class="fr-power"
        :aria-pressed="siteEnabled"
        v-tooltip="siteEnabled ? `Désactiver sur ${siteHost}` : `Réactiver sur ${siteHost}`"
        :aria-label="siteEnabled ? `Désactiver Friction Reader sur ${siteHost}` : `Réactiver Friction Reader sur ${siteHost}`"
        :disabled="togglingSite"
        @click="toggleSite"
      >
        <Icon name="power" :size="12" />
      </button>
    </div>

    <section v-show="panelOpen" id="friction-panel" class="fr-panel" role="region" aria-label="Friction Reader">
      <header class="fr-panel__header">
        <img v-if="launcherIconUrl" class="fr-panel__logo" :src="launcherIconUrl" alt="" width="22" height="22" />
        <h2 class="fr-panel__title">Friction Reader</h2>
        <span class="fr-badge fr-badge--accent" v-tooltip="`${items.length} friction${items.length > 1 ? 's' : ''} enregistrée${items.length > 1 ? 's' : ''}`">
          {{ items.length }}
        </span>
        <div class="fr-panel__actions">
          <button
            type="button"
            class="fr-btn fr-btn--ghost fr-btn--icon fr-btn--sm"
            v-tooltip="'Actualiser'"
            aria-label="Actualiser la liste"
            @click="refreshList"
          >
            <Icon name="refresh" :size="15" />
          </button>
          <button
            type="button"
            class="fr-btn fr-btn--ghost fr-btn--icon fr-btn--sm"
            v-tooltip="'Fermer'"
            aria-label="Fermer le panneau"
            @click="panelOpen = false"
          >
            <Icon name="close" :size="16" />
          </button>
        </div>
      </header>

      <div class="fr-panel__body">
        <div v-if="!siteEnabled" class="fr-off">
          <span class="fr-off__icon"><Icon name="power" :size="14" /></span>
          <p class="fr-off__text">
            <strong>Capture désactivée sur ce site.</strong>
            Vos surlignages sur {{ siteHost }} ne sont pas enregistrés.
          </p>
          <button type="button" class="fr-btn fr-btn--secondary fr-btn--sm" :disabled="togglingSite" @click="toggleSite">
            Réactiver
          </button>
        </div>
        <p v-else class="fr-panel__hint">
          Surlignez un passage difficile&#8239;: il s’ajoute ici. Dépliez «&#8239;Explication&#8239;» pour demander
          l’aide de l’IA.
        </p>

        <p v-if="lastError" class="fr-alert" role="alert">
          <Icon name="alert" :size="14" />
          <span>{{ lastError }}</span>
        </p>

        <article v-for="item in sortedItems" :key="item.id" class="fr-card">
          <div class="fr-card__head">
            <p class="fr-card__quote">{{ item.text }}</p>
            <div class="fr-card__side">
              <span class="fr-badge fr-badge--accent" v-tooltip="`Surligné ${item.score} fois`">×{{ item.score }}</span>
              <button
                type="button"
                class="fr-btn fr-btn--ghost fr-btn--danger fr-btn--icon fr-btn--sm"
                v-tooltip="'Supprimer'"
                :aria-label="`Supprimer « ${item.text.slice(0, 60)} »`"
                :disabled="deletingId === item.id"
                @click.stop="deleteFriction(item)"
              >
                <Icon name="trash" :size="14" />
              </button>
            </div>
          </div>

          <details class="fr-disclosure">
            <summary>
              <Icon name="chevronRight" :size="14" />
              Explication
              <span v-if="item.explanation" class="fr-card__done" v-tooltip="'Explication disponible'">
                <Icon name="check" :size="11" />
              </span>
            </summary>

            <div class="fr-explain">
              <template v-if="item.explanation">
                <p class="fr-explain__body">{{ item.explanation }}</p>
                <div class="fr-explain__foot">
                  <span class="fr-explain__by" v-tooltip="item.explanationBy">{{ item.explanationBy || 'IA' }}</span>
                  <button
                    type="button"
                    class="fr-btn fr-btn--ghost fr-btn--sm"
                    :disabled="explainLoadingId !== null"
                    @click="requestExplain(item, true)"
                  >
                    <span v-if="explainLoadingId === item.id" class="fr-spinner" />
                    <Icon v-else name="refresh" :size="13" />
                    {{ explainLoadingId === item.id ? 'Génération…' : 'Régénérer' }}
                  </button>
                </div>
              </template>
              <template v-else>
                <p class="fr-explain__intro">
                  Une définition courte et des repères pour poursuivre la lecture.
                </p>
                <button
                  type="button"
                  class="fr-btn fr-btn--primary fr-btn--sm"
                  :disabled="explainLoadingId !== null"
                  @click="requestExplain(item, false)"
                >
                  <span v-if="explainLoadingId === item.id" class="fr-spinner" />
                  <Icon v-else name="sparkles" :size="14" />
                  {{ explainLoadingId === item.id ? 'Génération…' : `Expliquer avec ${aiLabel}` }}
                </button>
              </template>

              <p v-if="explainErrors[item.id]" class="fr-alert" role="alert">
                <Icon name="alert" :size="14" />
                <span>{{ explainErrors[item.id] }}</span>
              </p>
            </div>
          </details>
        </article>

        <div v-if="sortedItems.length === 0" class="fr-empty">
          <span class="fr-empty__icon"><Icon name="highlighter" :size="18" /></span>
          <p>Aucune friction pour l’instant.</p>
        </div>
      </div>
    </section>
  </div>
</template>


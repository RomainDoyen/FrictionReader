<script lang="ts" setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import type { FrictionEntry } from '@/lib/types';
import {
  AI_PRESETS,
  AI_PROVIDERS,
  type AiProvider,
  DEFAULT_AI_PROVIDER,
  readAiSettings,
  writeAiSettings,
} from '@/lib/ai-presets';
import { CONTEXT_INVALIDATED_HINT, sendExtensionMessage } from '@/lib/extension-errors';
import { exportFrictionsPdf } from '@/lib/pdf';
import { hostOf } from '@/lib/text';
import { Icon } from '@/lib/ui/icon';
import { vTooltip } from '@/lib/ui/tooltip';

interface ModelList {
  models: string[];
  live: boolean;
  loading?: boolean;
  error?: string;
}

const tab = ref<'frictions' | 'ai'>('frictions');
const items = ref<FrictionEntry[]>([]);
const busy = ref(false);
const aiProvider = ref<AiProvider>(DEFAULT_AI_PROVIDER);
const aiKeys = reactive<Partial<Record<AiProvider, string>>>({});
const savedKeys = ref<Partial<Record<AiProvider, string>>>({});
const aiModels = reactive<Partial<Record<AiProvider, string>>>({});
const modelLists = reactive<Partial<Record<AiProvider, ModelList>>>({});
const settingsSaved = ref(false);
const popupError = ref<string | null>(null);
const headerIconUrl = ref('');
const deletingId = ref<string | null>(null);

const sorted = computed(() =>
  [...items.value].sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt),
);

async function load() {
  popupError.value = null;
  const res = await sendExtensionMessage<{ ok: boolean; items?: FrictionEntry[] }>({
    type: 'GET_FRICTIONS',
  });
  if (res === 'invalidated') {
    popupError.value = CONTEXT_INVALIDATED_HINT;
    return;
  }
  if (res?.ok && Array.isArray(res.items)) {
    items.value = res.items;
  }
}

async function exportPdf() {
  busy.value = true;
  popupError.value = null;
  try {
    await exportFrictionsPdf(sorted.value);
  } catch (err) {
    popupError.value = `Export PDF impossible : ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    busy.value = false;
  }
}

async function deleteOne(item: FrictionEntry) {
  if (deletingId.value) return;
  popupError.value = null;
  deletingId.value = item.id;
  try {
    const res = await sendExtensionMessage<{ ok: boolean; reason?: string }>({
      type: 'DELETE_FRICTION',
      payload: { frictionId: item.id },
    });
    if (res === 'invalidated') {
      popupError.value = CONTEXT_INVALIDATED_HINT;
      return;
    }
    if (res?.ok) {
      items.value = items.value.filter((e) => e.id !== item.id);
      return;
    }
    if (res?.reason === 'not_found') {
      await load();
      return;
    }
    popupError.value = 'Suppression impossible pour le moment.';
  } finally {
    deletingId.value = null;
  }
}

async function clearAll() {
  busy.value = true;
  try {
    const res = await sendExtensionMessage<{ ok: boolean }>({ type: 'CLEAR_FRICTIONS' });
    if (res === 'invalidated') {
      popupError.value = CONTEXT_INVALIDATED_HINT;
      return;
    }
    await load();
  } finally {
    busy.value = false;
  }
}

const preset = computed(() => AI_PRESETS[aiProvider.value]);

const currentKey = computed({
  get: () => aiKeys[aiProvider.value] ?? '',
  set: (value: string) => {
    aiKeys[aiProvider.value] = value;
  },
});

const currentModel = computed({
  get: () => aiModels[aiProvider.value] || preset.value.model,
  set: (value: string) => {
    aiModels[aiProvider.value] = value;
  },
});

const modelGroups = computed(() => {
  const list = modelLists[aiProvider.value];
  const available = list?.live && list.models.length ? list.models : preset.value.models;
  let featured = preset.value.models.filter((id) => available.includes(id));
  if (!featured.length) featured = available.slice(0, 6);
  return {
    extra: available.includes(currentModel.value) ? [] : [currentModel.value],
    featured,
    others: available.filter((id) => !featured.includes(id)),
  };
});

const canRefreshModels = computed(() => !!preset.value.modelsUrl || !!currentKey.value.trim());

const modelStatus = computed<{ text: string; error?: boolean }>(() => {
  const list = modelLists[aiProvider.value];
  if (list?.loading) return { text: 'Mise à jour de la liste…' };
  if (list?.error) return { text: `${list.error} Modèles conseillés affichés.`, error: true };
  if (list?.live) return { text: `Liste à jour · ${list.models.length} modèles` };
  if (!canRefreshModels.value) return { text: 'Renseignez la clé pour charger tous les modèles du compte.' };
  return { text: 'Modèles conseillés.' };
});

const keyStatus = computed<{ text: string; ok: boolean }>(() => {
  const draft = currentKey.value.trim();
  const saved = savedKeys.value[aiProvider.value] ?? '';
  if (saved && draft === saved) return { text: 'Enregistrée', ok: true };
  if (draft) return { text: 'À enregistrer', ok: false };
  return { text: 'Aucune clé', ok: false };
});

const activeKeyMissing = computed(() => !savedKeys.value[aiProvider.value]);

function modelLabel(id: string): string {
  return id === 'mammouth-recommended' ? 'mammouth-recommended (auto)' : id;
}

async function loadModels(provider: AiProvider, force = false) {
  const apiKey = aiKeys[provider]?.trim() ?? '';
  if (!AI_PRESETS[provider].modelsUrl && !apiKey) return;
  const entry = modelLists[provider];
  if (entry?.loading || (entry && !force)) return;
  const previous = { models: entry?.models ?? [], live: !!entry?.live };
  modelLists[provider] = { ...previous, loading: true };
  const res = await sendExtensionMessage<{ ok: boolean; models?: string[] | null; detail?: string }>({
    type: 'LIST_MODELS',
    payload: { provider, apiKey },
  });
  if (res === 'invalidated') {
    modelLists[provider] = previous;
    popupError.value = CONTEXT_INVALIDATED_HINT;
    return;
  }
  modelLists[provider] =
    res?.ok && res.models
      ? { models: res.models, live: true }
      : { ...previous, error: res?.detail || 'Liste des modèles indisponible.' };
}

async function loadAiSettings() {
  const s = await readAiSettings();
  Object.assign(aiKeys, s.keys);
  Object.assign(aiModels, s.models);
  savedKeys.value = { ...s.keys };
  aiProvider.value = s.provider;
  void loadModels(s.provider);
}

async function saveAiSettings() {
  busy.value = true;
  settingsSaved.value = false;
  try {
    const keys: Partial<Record<AiProvider, string>> = {};
    for (const provider of AI_PROVIDERS) {
      const key = aiKeys[provider]?.trim();
      if (key) keys[provider] = key;
    }
    await writeAiSettings({ provider: aiProvider.value, models: { ...aiModels }, keys });
    savedKeys.value = keys;
    settingsSaved.value = true;
    setTimeout(() => {
      settingsSaved.value = false;
    }, 2500);
    void loadModels(aiProvider.value, !modelLists[aiProvider.value]?.live);
  } finally {
    busy.value = false;
  }
}

watch(aiProvider, (provider) => void loadModels(provider));

onMounted(async () => {
  headerIconUrl.value = browser.runtime.getURL('/icon/128.png');
  await load();
  await loadAiSettings();
});
</script>

<template>
  <div class="popup">
    <header class="popup__head">
      <img v-if="headerIconUrl" class="popup__logo" :src="headerIconUrl" alt="" width="36" height="36" />
      <div class="popup__titles">
        <h1 class="popup__title">Friction Reader</h1>
        <p class="popup__sub">Concepts qui ont ralenti votre lecture</p>
      </div>
      <button
        v-if="tab === 'frictions'"
        type="button"
        class="fr-btn fr-btn--ghost fr-btn--icon"
        v-tooltip="'Actualiser la liste'"
        aria-label="Actualiser la liste"
        :disabled="busy"
        @click="load"
      >
        <Icon name="refresh" />
      </button>
    </header>

    <nav class="fr-tabs popup__tabs" role="tablist" aria-label="Sections">
      <button
        id="tab-frictions"
        type="button"
        class="fr-tab"
        role="tab"
        aria-controls="panel-frictions"
        :aria-selected="tab === 'frictions'"
        @click="tab = 'frictions'"
      >
        Frictions
        <span class="fr-badge popup__tab-count">{{ sorted.length }}</span>
      </button>
      <button
        id="tab-ai"
        type="button"
        class="fr-tab"
        role="tab"
        aria-controls="panel-ai"
        :aria-selected="tab === 'ai'"
        @click="tab = 'ai'"
      >
        Intelligence artificielle
        <span v-if="activeKeyMissing" class="popup__dot" v-tooltip="'Aucune clé enregistrée pour ce fournisseur'" />
      </button>
    </nav>

    <p v-if="popupError" class="fr-alert popup__alert" role="alert">
      <Icon name="alert" />
      <span>{{ popupError }}</span>
    </p>

    <section
      v-show="tab === 'frictions'"
      id="panel-frictions"
      class="popup__panel"
      role="tabpanel"
      aria-labelledby="tab-frictions"
    >
      <ul v-if="sorted.length" class="list">
        <li v-for="item in sorted" :key="item.id" class="list__item">
          <span class="fr-badge fr-badge--accent list__score" v-tooltip="`Surligné ${item.score} fois`">
            ×{{ item.score }}
          </span>
          <div class="list__body">
            <p class="list__text">{{ item.text }}</p>
            <p class="list__meta" v-tooltip="item.url">
              <span class="list__page">{{ item.pageTitle || 'Sans titre' }}</span>
              <span aria-hidden="true">·</span>
              <span class="list__host">{{ hostOf(item.url) }}</span>
            </p>
            <p v-if="item.explanation" class="list__explained">
              <Icon name="sparkles" :size="12" />
              Expliqué
            </p>
          </div>
          <button
            type="button"
            class="fr-btn fr-btn--ghost fr-btn--danger fr-btn--icon fr-btn--sm list__delete"
            v-tooltip="'Supprimer'"
            :aria-label="`Supprimer « ${item.text.slice(0, 60)} »`"
            :disabled="busy || deletingId === item.id"
            @click="deleteOne(item)"
          >
            <Icon name="trash" :size="15" />
          </button>
        </li>
      </ul>

      <div v-else class="empty">
        <span class="empty__icon"><Icon name="highlighter" :size="20" /></span>
        <p class="empty__title">Aucune friction pour l’instant</p>
        <p class="empty__text">Surlignez un mot ou un passage sur une page web&#8239;: il apparaîtra ici.</p>
      </div>

      <footer class="popup__foot">
        <button
          type="button"
          class="fr-btn fr-btn--primary fr-grow"
          :disabled="busy || sorted.length === 0"
          @click="exportPdf"
        >
          <Icon name="download" />
          Télécharger le PDF
        </button>
        <button
          type="button"
          class="fr-btn fr-btn--secondary"
          :disabled="busy || sorted.length === 0"
          @click="clearAll"
        >
          <Icon name="trash" :size="15" />
          Tout effacer
        </button>
      </footer>
    </section>

    <section
      v-show="tab === 'ai'"
      id="panel-ai"
      class="popup__panel popup__panel--form"
      role="tabpanel"
      aria-labelledby="tab-ai"
    >
      <fieldset class="fr-field">
        <legend class="fr-label popup__legend">Fournisseur</legend>
        <div class="providers">
          <label v-for="id in AI_PROVIDERS" :key="id" class="fr-option-card">
            <input v-model="aiProvider" class="fr-radio" type="radio" name="ai-provider" :value="id" />
            <span class="fr-option-card__text">
              <span class="fr-option-card__title">{{ AI_PRESETS[id].label }}</span>
              <span class="fr-option-card__hint">{{ AI_PRESETS[id].hint }}</span>
            </span>
          </label>
        </div>
      </fieldset>

      <div class="fr-field">
        <div class="fr-field__head">
          <label class="fr-label" for="fr-ai-key">Clé API {{ preset.label }}</label>
          <span class="fr-badge" :class="{ 'fr-badge--success': keyStatus.ok }">
            <Icon v-if="keyStatus.ok" name="check" :size="11" />
            {{ keyStatus.text }}
          </span>
        </div>
        <input
          id="fr-ai-key"
          v-model="currentKey"
          class="fr-input"
          type="password"
          name="ai-key"
          autocomplete="off"
          spellcheck="false"
          placeholder="Collez votre clé"
        />
        <p class="fr-help">
          <a class="fr-link" :href="preset.keyUrl" target="_blank" rel="noreferrer">
            Créer une clé {{ preset.label }}
            <Icon name="external" :size="12" />
          </a>
          · stockée sur cet appareil
        </p>
      </div>

      <div class="fr-field">
        <label class="fr-label" for="fr-ai-model">Modèle</label>
        <div class="fr-row">
          <span class="fr-select fr-grow">
            <select id="fr-ai-model" v-model="currentModel" v-tooltip="currentModel">
              <option v-for="id in modelGroups.extra" :key="id" :value="id">{{ modelLabel(id) }}</option>
              <optgroup label="Modèles conseillés">
                <option v-for="id in modelGroups.featured" :key="id" :value="id">{{ modelLabel(id) }}</option>
              </optgroup>
              <optgroup v-if="modelGroups.others.length" :label="`Tous les modèles (${modelGroups.others.length})`">
                <option v-for="id in modelGroups.others" :key="id" :value="id">{{ modelLabel(id) }}</option>
              </optgroup>
            </select>
          </span>
          <button
            type="button"
            class="fr-btn fr-btn--secondary fr-btn--icon"
            v-tooltip="'Actualiser la liste des modèles'"
            aria-label="Actualiser la liste des modèles"
            :disabled="!canRefreshModels || modelLists[aiProvider]?.loading"
            @click="loadModels(aiProvider, true)"
          >
            <span v-if="modelLists[aiProvider]?.loading" class="fr-spinner" />
            <Icon v-else name="refresh" />
          </button>
        </div>
        <p class="fr-help" :class="{ 'fr-help--error': modelStatus.error }" aria-live="polite">
          {{ modelStatus.text }}
        </p>
      </div>

      <button
        type="button"
        class="fr-btn fr-btn--primary fr-btn--block"
        :disabled="busy"
        aria-live="polite"
        @click="saveAiSettings"
      >
        <template v-if="settingsSaved">
          <Icon name="check" />
          Enregistré
        </template>
        <template v-else>Enregistrer</template>
      </button>
    </section>
  </div>
</template>


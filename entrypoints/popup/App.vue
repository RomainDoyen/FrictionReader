<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { jsPDF } from 'jspdf';
import type { AiSettings, FrictionEntry } from '@/lib/types';
import { CONTEXT_INVALIDATED_HINT, sendExtensionMessage } from '@/lib/extension-errors';
import { excerpt } from '@/lib/text';

const AI_STORAGE_KEY = 'aiSettings';

const items = ref<FrictionEntry[]>([]);
const busy = ref(false);
const mistralKey = ref('');
const mistralModel = ref('mistral-small-latest');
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

function exportPdf() {
  busy.value = true;
  try {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    doc.setFontSize(16);
    doc.text('Résumé de friction', 14, 18);
    doc.setFontSize(10);
    doc.setTextColor(80, 80, 80);
    doc.text(`Généré le ${new Date().toLocaleString('fr-FR')}`, 14, 26);
    doc.setTextColor(0, 0, 0);

    let y = 34;
    const lineHeight = 5.5;
    const maxWidth = 182;

    for (const item of sorted.value) {
      const header = `${item.pageTitle || 'Sans titre'} — ${item.url}`;
      const headLines = doc.splitTextToSize(header, maxWidth);
      for (const line of headLines) {
        if (y > 285) {
          doc.addPage();
          y = 16;
        }
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.setTextColor(90, 90, 90);
        doc.text(line, 14, y);
        y += lineHeight - 1;
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.setTextColor(0, 0, 0);
      const body = `[×${item.score}] ${item.text}`;
      const bodyLines = doc.splitTextToSize(body, maxWidth);
      for (const line of bodyLines) {
        if (y > 285) {
          doc.addPage();
          y = 16;
        }
        doc.text(line, 14, y);
        y += lineHeight;
      }
      if (item.explanation) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.setTextColor(70, 70, 70);
        const exTitle = 'Explication (Mistral)';
        if (y > 278) {
          doc.addPage();
          y = 16;
        }
        doc.text(exTitle, 14, y);
        y += lineHeight;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(40, 40, 40);
        const exLines = doc.splitTextToSize(item.explanation, maxWidth);
        for (const line of exLines) {
          if (y > 285) {
            doc.addPage();
            y = 16;
          }
          doc.text(line, 14, y);
          y += lineHeight;
        }
        doc.setTextColor(0, 0, 0);
      }
      y += 3;
    }

    doc.save('resume-de-friction.pdf');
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

async function loadMistralSettings() {
  const r = await browser.storage.local.get(AI_STORAGE_KEY);
  const s = r[AI_STORAGE_KEY] as AiSettings | undefined;
  mistralKey.value = s?.mistralApiKey ?? '';
  mistralModel.value = s?.mistralModel?.trim() || 'mistral-small-latest';
}

async function saveMistralSettings() {
  busy.value = true;
  settingsSaved.value = false;
  try {
    const payload: AiSettings = {
      mistralApiKey: mistralKey.value.trim(),
      mistralModel: mistralModel.value.trim() || 'mistral-small-latest',
    };
    await browser.storage.local.set({ [AI_STORAGE_KEY]: payload });
    settingsSaved.value = true;
    setTimeout(() => {
      settingsSaved.value = false;
    }, 2500);
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  headerIconUrl.value = browser.runtime.getURL('/icon/128.png');
  await load();
  await loadMistralSettings();
});
</script>

<template>
  <div class="popup">
    <header class="popup__head">
      <div class="popup__brand">
        <img
          v-if="headerIconUrl"
          class="popup__logo"
          :src="headerIconUrl"
          alt=""
          width="40"
          height="40"
          decoding="async"
        />
        <div>
          <h1 class="popup__title">Friction Reader</h1>
          <p class="popup__sub">Session courante — concepts qui ont ralenti la lecture</p>
        </div>
      </div>
    </header>

    <p v-if="popupError" class="popup__err">{{ popupError }}</p>

    <section class="popup__actions">
      <button type="button" class="btn btn--primary" :disabled="busy || sorted.length === 0" @click="exportPdf">
        Télécharger le PDF
      </button>
      <button type="button" class="btn btn--ghost" :disabled="busy || sorted.length === 0" @click="clearAll">
        Effacer la liste
      </button>
      <button type="button" class="btn btn--ghost" :disabled="busy" @click="load">Actualiser</button>
    </section>

    <ul class="list">
      <li v-for="item in sorted" :key="item.id" class="list__item">
        <div class="list__score" :title="'Friction × ' + item.score">×{{ item.score }}</div>
        <div class="list__body">
          <p class="list__text">{{ excerpt(item.text, 200) }}</p>
          <p class="list__meta">{{ item.pageTitle }}</p>
        </div>
        <button
          type="button"
          class="list__delete"
          title="Supprimer cet enregistrement"
          :aria-label="'Supprimer : ' + excerpt(item.text, 80)"
          :disabled="busy || deletingId === item.id"
          @click="deleteOne(item)"
        >
          Suppr.
        </button>
      </li>
    </ul>

    <p v-if="sorted.length === 0" class="empty">
      Aucune friction pour l’instant. Surlignez un mot ou un passage sur une page web.
    </p>

    <section class="mistral">
      <h2 class="mistral__title">Mistral AI</h2>
      <p class="mistral__hint">
        Créez une clé sur
        <a href="https://console.mistral.ai/" target="_blank" rel="noreferrer">console.mistral.ai</a>
        — elle reste dans le stockage local du navigateur.
      </p>
      <label class="mistral__label" for="fr-mistral-key">Clé API</label>
      <input
        id="fr-mistral-key"
        v-model="mistralKey"
        class="mistral__input"
        type="password"
        name="mistral-key"
        autocomplete="off"
        placeholder="••••••••"
      />
      <label class="mistral__label" for="fr-mistral-model">Modèle</label>
      <input
        id="fr-mistral-model"
        v-model="mistralModel"
        class="mistral__input"
        type="text"
        name="mistral-model"
        autocomplete="off"
        placeholder="mistral-small-latest"
      />
      <button type="button" class="btn btn--primary mistral__save" :disabled="busy" @click="saveMistralSettings">
        Enregistrer la clé
      </button>
      <p v-if="settingsSaved" class="mistral__ok">Paramètres enregistrés.</p>
    </section>
  </div>
</template>

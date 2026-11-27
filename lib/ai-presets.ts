export type AiProvider = 'mistral' | 'mammouth' | 'anthropic' | 'openai' | 'gemini';

export interface AiPreset {
  label: string;
  hint: string;
  /** Modèle utilisé tant que l’utilisateur n’en a pas choisi un autre */
  model: string;
  /** Repli hors ligne ; fixe aussi l’ordre des modèles mis en avant */
  models: string[];
  keyUrl: string;
  /** Racine d’une API au format OpenAI (`/chat/completions`, `/models`) */
  baseUrl?: string;
  /** Liste publique des modèles, consultable sans clé */
  modelsUrl?: string;
  /** Paramètres ajoutés à la requête de chat (format OpenAI uniquement) */
  tuning?: Record<string, number>;
}

export const AI_PRESETS: Record<AiProvider, AiPreset> = {
  mistral: {
    label: 'Mistral AI',
    hint: 'Modèles européens',
    model: 'mistral-small-latest',
    models: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest'],
    keyUrl: 'https://console.mistral.ai/api-keys',
    baseUrl: 'https://api.mistral.ai/v1',
    tuning: { temperature: 0.35, max_tokens: 700 },
  },
  mammouth: {
    label: 'Mammouth AI',
    hint: 'Tous les modèles',
    model: 'mammouth-recommended',
    models: [
      'mammouth-recommended',
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'claude-fable-5.2',
      'claude-haiku-5-5',
      'gpt-6.2-sol',
      'gpt-6.2-astra',
      'gpt-6-luna',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-argon',
      'gemini-4-hydrogen',
      'grok-4.7',
      'mistral-large-4',
      'deepseek-v4-pro',
      'kimi-k3.1-pro',
      'glm-5.3',
      'qwen3.8-2.4t-a95b',
    ],
    keyUrl: 'https://mammouth.ai/app/account/settings/api',
    baseUrl: 'https://api.mammouth.ai/v1',
    modelsUrl: 'https://api.mammouth.ai/public/models',
    tuning: { temperature: 0.35 },
  },
  anthropic: {
    label: 'Anthropic',
    hint: 'Claude',
    model: 'claude-sonnet-5-5',
    models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-haiku-5-5'],
    keyUrl: 'https://console.anthropic.com/settings/keys',
  },
  openai: {
    label: 'OpenAI',
    hint: 'GPT',
    model: 'gpt-6.2-sol',
    models: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6-luna'],
    keyUrl: 'https://platform.openai.com/api-keys',
    baseUrl: 'https://api.openai.com/v1',
  },
  gemini: {
    label: 'Google Gemini',
    hint: 'Gemini',
    model: 'gemini-4-neon',
    models: ['gemini-4-neon', 'gemini-4-carbon', 'gemini-4-argon', 'gemini-4-hydrogen'],
    keyUrl: 'https://aistudio.google.com/apikey',
  },
};

export const AI_PROVIDERS = Object.keys(AI_PRESETS) as AiProvider[];

export const DEFAULT_AI_PROVIDER: AiProvider = 'mistral';

export const AI_SETTINGS_KEY = 'aiSettings';

export interface AiSettings {
  provider: AiProvider;
  /** Modèle choisi pour chaque fournisseur */
  models: Partial<Record<AiProvider, string>>;
  /** Une clé par fournisseur, conservée quand on change de fournisseur */
  keys: Partial<Record<AiProvider, string>>;
}

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === 'string' && value in AI_PRESETS;
}

/** Accepte aussi l’ancien format `{ mistralApiKey, mistralModel }`. */
export function normalizeAiSettings(raw: unknown): AiSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const settings: AiSettings = {
    provider: isAiProvider(r.provider) ? r.provider : DEFAULT_AI_PROVIDER,
    models: {},
    keys: {},
  };
  for (const [field, target] of [
    ['models', settings.models],
    ['keys', settings.keys],
  ] as const) {
    const source = r[field];
    if (!source || typeof source !== 'object') continue;
    for (const [provider, value] of Object.entries(source)) {
      if (isAiProvider(provider) && typeof value === 'string' && value.trim()) target[provider] = value.trim();
    }
  }
  if (typeof r.mistralApiKey === 'string' && r.mistralApiKey.trim() && !settings.keys.mistral) {
    settings.keys.mistral = r.mistralApiKey.trim();
  }
  if (typeof r.mistralModel === 'string' && r.mistralModel.trim() && !settings.models.mistral) {
    settings.models.mistral = r.mistralModel.trim();
  }
  return settings;
}

export function modelFor(settings: AiSettings, provider: AiProvider = settings.provider): string {
  return settings.models[provider] || AI_PRESETS[provider].model;
}

export async function readAiSettings(): Promise<AiSettings> {
  const r = await browser.storage.local.get(AI_SETTINGS_KEY);
  return normalizeAiSettings(r[AI_SETTINGS_KEY]);
}

export async function writeAiSettings(settings: AiSettings): Promise<void> {
  await browser.storage.local.set({ [AI_SETTINGS_KEY]: settings });
}

const NON_CHAT =
  /embed|image|imagen|veo|banana|whisper|tts|audio|transcri|realtime|moderation|dall-e|sora|search-preview|computer-use|ocr/i;

export function isChatModel(id: string): boolean {
  return !NON_CHAT.test(id);
}

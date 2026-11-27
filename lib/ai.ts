import { AI_PRESETS, type AiProvider, isChatModel } from '@/lib/ai-presets';

const SYSTEM_PROMPT =
  'Tu es un assistant pédagogique pour la lecture d’articles techniques. Réponds toujours en français. ' +
  'Donne une explication courte (environ 4 à 8 phrases) : définitions nécessaires, pourquoi le passage peut bloquer, ' +
  'et une reformulation simple si utile. Pas de markdown, pas de liste à puces sauf si indispensable. ' +
  'Ne invente pas de faits sur le fond du domaine si tu n’es pas sûr : dis-le brièvement.';

const REQUEST_TIMEOUT_MS = 120_000;

const ANTHROPIC_HEADERS = {
  'anthropic-version': '2023-06-01',
  // Sans cet en-tête, l’API refuse les requêtes portant une origine de navigateur.
  'anthropic-dangerous-direct-browser-access': 'true',
};

interface HttpRequest {
  url: string;
  headers: Record<string, string>;
  body?: unknown;
}

function scrub(text: string, secret: string): string {
  return secret ? text.split(secret).join('•••') : text;
}

async function callJson(req: HttpRequest, apiKey: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(req.url, {
      method: req.body === undefined ? 'GET' : 'POST',
      headers: req.body === undefined ? req.headers : { 'Content-Type': 'application/json', ...req.headers },
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new Error('Le fournisseur n’a pas répondu à temps.');
    }
    throw new Error(`Connexion au fournisseur impossible (${scrub(String(err), apiKey)}).`);
  }
  const raw = await res.text();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error('Clé API refusée.');
    if (res.status === 429) throw new Error('Quota ou limite du fournisseur atteinte.');
    throw new Error(`Le fournisseur a répondu ${res.status}. ${scrub(raw, apiKey).slice(0, 240)}`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Réponse du fournisseur illisible (JSON invalide).');
  }
}

function userPrompt(p: { pageTitle: string; pageUrl: string; passage: string }): string {
  return (
    `Page : ${p.pageTitle}\nURL : ${p.pageUrl}\n\n` +
    `Passage surligné par le lecteur :\n${p.passage}\n\n` +
    `Explique ce qui pose difficulté et ce qu’il faut comprendre pour poursuivre la lecture.`
  );
}

// La réflexion adaptative des Claude récents est décomptée de max_tokens ;
// les Claude 3 refusent une valeur au-delà de leur propre limite de sortie.
function anthropicMaxTokens(model: string): number {
  if (/claude-3-(5|7)/.test(model)) return 8192;
  if (/claude-3/.test(model)) return 4096;
  return 16000;
}

function chatRequest(provider: AiProvider, model: string, apiKey: string, prompt: string): HttpRequest {
  if (provider === 'anthropic') {
    return {
      url: 'https://api.anthropic.com/v1/messages',
      headers: { 'x-api-key': apiKey, ...ANTHROPIC_HEADERS },
      body: {
        model,
        max_tokens: anthropicMaxTokens(model),
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: prompt }],
      },
    };
  }
  if (provider === 'gemini') {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: { 'x-goog-api-key': apiKey },
      body: {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      },
    };
  }
  const preset = AI_PRESETS[provider];
  return {
    url: `${preset.baseUrl}/chat/completions`,
    headers: { Authorization: `Bearer ${apiKey}` },
    body: {
      model,
      ...preset.tuning,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
    },
  };
}

type TextPart = { type?: string; text?: string; thought?: boolean };

function joinText(parts: TextPart[] | undefined, keep: (p: TextPart) => boolean): string {
  return (parts ?? [])
    .filter(keep)
    .map((p) => p.text ?? '')
    .join('');
}

function textFrom(provider: AiProvider, json: unknown): { text: string; stop: string } {
  if (provider === 'anthropic') {
    const data = json as { content?: TextPart[]; stop_reason?: string };
    return { text: joinText(data.content, (p) => p.type === 'text'), stop: data.stop_reason ?? '' };
  }
  if (provider === 'gemini') {
    const candidate = (json as { candidates?: { content?: { parts?: TextPart[] }; finishReason?: string }[] })
      .candidates?.[0];
    return { text: joinText(candidate?.content?.parts, (p) => !p.thought), stop: candidate?.finishReason ?? '' };
  }
  const choice = (json as { choices?: { message?: { content?: string | TextPart[] }; finish_reason?: string }[] })
    .choices?.[0];
  const content = choice?.message?.content;
  // Les modèles de raisonnement Mistral renvoient une liste de blocs (texte et réflexion).
  const text = typeof content === 'string' ? content : joinText(content, (p) => p.type === 'text');
  return { text, stop: choice?.finish_reason ?? '' };
}

export async function explainPassage(params: {
  provider: AiProvider;
  apiKey: string;
  model: string;
  pageTitle: string;
  pageUrl: string;
  passage: string;
}): Promise<string> {
  const req = chatRequest(params.provider, params.model, params.apiKey, userPrompt(params));
  const json = await callJson(req, params.apiKey);
  const { text, stop } = textFrom(params.provider, json);
  if (!text.trim()) {
    throw new Error(`Réponse vide du modèle${stop ? ` (arrêt : ${stop})` : ''}.`);
  }
  return text.trim();
}

function modelsRequest(provider: AiProvider, apiKey: string): HttpRequest | null {
  const preset = AI_PRESETS[provider];
  if (preset.modelsUrl) return { url: preset.modelsUrl, headers: {} };
  if (!apiKey) return null;
  if (provider === 'anthropic') {
    return {
      url: 'https://api.anthropic.com/v1/models?limit=100',
      headers: { 'x-api-key': apiKey, ...ANTHROPIC_HEADERS },
    };
  }
  if (provider === 'gemini') {
    return {
      url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
      headers: { 'x-goog-api-key': apiKey },
    };
  }
  return { url: `${preset.baseUrl}/models`, headers: { Authorization: `Bearer ${apiKey}` } };
}

interface ListedModel {
  id: string;
  created: number;
}

function modelsFrom(provider: AiProvider, json: unknown): ListedModel[] {
  if (provider === 'gemini') {
    return ((json as { models?: { name?: string; supportedGenerationMethods?: string[] }[] }).models ?? [])
      .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => ({ id: String(m.name ?? '').replace(/^models\//, ''), created: 0 }));
  }
  const data = (
    json as {
      data?: { id?: string; created?: number; created_at?: string; capabilities?: { completion_chat?: boolean } }[];
    }
  ).data;
  return (data ?? [])
    .filter((m) => m.capabilities?.completion_chat !== false)
    .map((m) => ({
      id: String(m.id ?? ''),
      created: Number(m.created) || Date.parse(m.created_at ?? '') / 1000 || 0,
    }));
}

/** Modèles de chat du compte, du plus récent au plus ancien. `null` si une clé est nécessaire. */
export async function listModels(provider: AiProvider, apiKey: string): Promise<string[] | null> {
  const req = modelsRequest(provider, apiKey);
  if (!req) return null;
  const entries = modelsFrom(provider, await callJson(req, apiKey)).filter((m) => m.id && isChatModel(m.id));
  entries.sort((a, b) => b.created - a.created || a.id.localeCompare(b.id, 'en', { numeric: true }));
  return [...new Set(entries.map((m) => m.id))];
}

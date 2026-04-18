const MISTRAL_CHAT_URL = 'https://api.mistral.ai/v1/chat/completions';

export async function explainPassageWithMistral(params: {
  apiKey: string;
  model: string;
  pageTitle: string;
  pageUrl: string;
  passage: string;
}): Promise<string> {
  const res = await fetch(MISTRAL_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model || 'mistral-small-latest',
      temperature: 0.35,
      max_tokens: 700,
      messages: [
        {
          role: 'system',
          content:
            'Tu es un assistant pédagogique pour la lecture d’articles techniques. Réponds toujours en français. ' +
            'Donne une explication courte (environ 4 à 8 phrases) : définitions nécessaires, pourquoi le passage peut bloquer, ' +
            'et une reformulation simple si utile. Pas de markdown, pas de liste à puces sauf si indispensable. ' +
            'Ne invente pas de faits sur le fond du domaine si tu n’es pas sûr : dis-le brièvement.',
        },
        {
          role: 'user',
          content:
            `Page : ${params.pageTitle}\nURL : ${params.pageUrl}\n\n` +
            `Passage surligné par le lecteur :\n${params.passage}\n\n` +
            `Explique ce qui pose difficulté et ce qu’il faut comprendre pour poursuivre la lecture.`,
        },
      ],
    }),
  });

  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Mistral (${res.status}) : ${raw.slice(0, 280)}`);
  }

  let data: { choices?: { message?: { content?: string } }[] };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    throw new Error('Réponse Mistral invalide (JSON).');
  }

  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error('Réponse vide du modèle.');
  }
  return text;
}

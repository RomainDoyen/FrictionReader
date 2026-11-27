# Friction Reader

<p align="center">
  <img
    src="./assets/FrictionReader.png"
    alt="Logo Friction Reader"
    width="128"
    height="128"
    style="border-radius: 24px;"
  />
</p>

<p align="center">
  <strong>Extension navigateur</strong> — repère les passages de lecture difficiles (surlignage, score de friction),<br />
  propose des explications par l’<strong>IA de votre choix</strong> (Mistral, Mammouth, Anthropic, OpenAI, Gemini)<br />
  et un <strong>export PDF</strong> de session.
</p>

<p align="center">
  Compatible <strong>Chrome</strong>, <strong>Edge</strong> et <strong>Firefox</strong> (builds via <a href="https://wxt.dev">WXT</a>).
</p>

## Documentation

**Tout est expliqué dans la documentation statique** : fonctionnalités, logo / icônes, commandes de build, **installation de l’extension par navigateur** après build, utilisation, développement et dépannage.

→ Ouvrez [`docs/index.html`](./docs/index.html) dans le navigateur ou servez le dossier [`docs/`](./docs/) avec n’importe quel serveur HTTP statique.

**Logo** : source [`assets/FrictionReader.png`](./assets/FrictionReader.png) ; les tailles barre d’outils / popup sont générées dans `public/icon/` (`npm run icons`).

## Prérequis

- [Node.js](https://nodejs.org/) 18+
- Python 3 + Pillow pour `npm run icons` (optionnel si les icônes sont déjà générées)

## Développement

```bash
npm install
npm run dev
```

- `npm run dev:edge` / `npm run dev:firefox` — autres navigateurs

## Build

```bash
npm run icons    # régénère public/icon/*.png depuis assets/FrictionReader.png
npm run build
npm run build:edge
npm run build:firefox
```

Artefacts sous `.output/<cible>/`.

## Vérification TypeScript

```bash
npm run compile
```

## Archives (stores)

```bash
npm run zip
npm run zip:edge
npm run zip:firefox
```

import { existsSync } from 'node:fs';
import { defineConfig } from 'wxt';

/**
 * Binaire Chromium pour l’auto-lancement en dev (web-ext).
 * Ne pas utiliser les wrappers Flatpak/Snap : le CDP échoue souvent (« File path cannot be resolved »).
 */
function resolveChromiumBinary(): string | undefined {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ].filter((p): p is string => typeof p === 'string' && p.length > 0);

  return candidates.find((p) => existsSync(p));
}

const chromiumBinary = resolveChromiumBinary();

export default defineConfig({
  modules: ['@wxt-dev/module-vue'],
  suppressWarnings: {
    firefoxDataCollection: true,
  },
  manifest: {
    name: 'Friction Reader',
    description:
      'Repère les passages difficiles (surlignage, répétitions) et exporte un résumé de friction en PDF.',
    permissions: ['storage'],
    host_permissions: ['http://*/*', 'https://*/*'],
    action: {
      default_title: 'Friction Reader',
    },
    web_accessible_resources: [
      {
        resources: [
          'icon/16.png',
          'icon/32.png',
          'icon/48.png',
          'icon/96.png',
          'icon/128.png',
          'fonts/dm-sans.woff2',
        ],
        matches: ['<all_urls>'],
      },
    ],
  },
  webExt: chromiumBinary
    ? {
        binaries: {
          chrome: chromiumBinary,
          edge: chromiumBinary,
        },
      }
    : {
        disabled: true,
      },
});

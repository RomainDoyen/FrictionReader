import { createApp } from 'vue';
import ContentApp from './ContentApp.vue';
import tokensCss from '@/lib/ui/tokens.css?inline';
import controlsCss from '@/lib/ui/controls.css?inline';
import contentCss from './content.css?inline';

const FONT_STYLE_ID = 'friction-reader-font';

/** Les @font-face d’un shadow DOM sont ignorés : la police est déclarée dans le document. */
function declareFont() {
  if (document.getElementById(FONT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = FONT_STYLE_ID;
  style.textContent = `@font-face {
  font-family: 'Friction Reader Sans';
  src: url('${browser.runtime.getURL('/fonts/dm-sans.woff2')}') format('woff2');
  font-weight: 100 1000;
  font-style: normal;
  font-display: swap;
}`;
  (document.head ?? document.documentElement).appendChild(style);
}

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_idle',
  main() {
    declareFont();

    const host = document.createElement('div');
    host.id = 'friction-reader-host';
    host.setAttribute('data-friction-reader', 'root');
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.zIndex = '2147483645';
    host.style.pointerEvents = 'none';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = [tokensCss, controlsCss, contentCss].join('\n');
    shadow.appendChild(style);

    const mount = document.createElement('div');
    mount.className = 'fr-root';
    shadow.appendChild(mount);

    document.documentElement.appendChild(host);

    createApp(ContentApp).mount(mount);
  },
});

import { createApp } from 'vue';
import ContentApp from './ContentApp.vue';
import contentCss from './content.css?inline';

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_idle',
  main() {
    const host = document.createElement('div');
    host.id = 'friction-reader-host';
    host.setAttribute('data-friction-reader', 'root');
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.zIndex = '2147483645';
    host.style.pointerEvents = 'none';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = contentCss;
    shadow.appendChild(style);

    const mount = document.createElement('div');
    mount.className = 'fr-root';
    shadow.appendChild(mount);

    document.documentElement.appendChild(host);

    createApp(ContentApp).mount(mount);
  },
});

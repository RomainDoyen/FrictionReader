import type { Directive } from 'vue';

/*
 * Infobulle à la charte, en remplacement de l’attribut `title` (non stylable).
 * Un seul élément par document ou shadow root, positionné en `fixed` pour ne pas
 * être rogné par les zones qui défilent.
 */

const SHOW_DELAY = 400;
/** Délai réduit quand on enchaîne les survols (une infobulle vient de se fermer). */
const WARM_DELAY = 60;
const WARM_WINDOW = 500;
const GAP = 8;
const EDGE = 6;
const ARROW_INSET = 10;

interface Tip {
  root: HTMLDivElement;
  label: HTMLSpanElement;
  arrow: HTMLSpanElement;
}

interface Handlers {
  enter: (e: PointerEvent) => void;
  leave: () => void;
  focus: () => void;
  blur: () => void;
  down: () => void;
}

const tips = new WeakMap<Document | ShadowRoot, Tip>();
const handlers = new WeakMap<HTMLElement, Handlers>();
let uid = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let anchor: HTMLElement | null = null;
let hiddenAt = 0;

function tipFor(el: HTMLElement): Tip {
  const scope = el.getRootNode() as Document | ShadowRoot;
  const existing = tips.get(scope);
  if (existing) return existing;

  const doc = el.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'fr-tooltip';
  root.id = `fr-tooltip-${++uid}`;
  root.setAttribute('role', 'tooltip');
  const label = doc.createElement('span');
  const arrow = doc.createElement('span');
  arrow.className = 'fr-tooltip__arrow';
  root.append(label, arrow);
  (scope instanceof ShadowRoot ? scope : doc.body).appendChild(root);

  scope.addEventListener('scroll', hide, true);
  scope.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape') hide();
  });

  const tip = { root, label, arrow };
  tips.set(scope, tip);
  return tip;
}

function place(tip: Tip, el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const view = el.ownerDocument.documentElement;
  const vw = view.clientWidth;
  tip.root.style.left = '0px';
  tip.root.style.top = '0px';
  const w = tip.root.offsetWidth;
  const h = tip.root.offsetHeight;

  if (el.dataset.frTooltipSide === 'left' && r.left - w - GAP >= EDGE) {
    const middle = r.top + r.height / 2;
    const top = Math.min(Math.max(middle - h / 2, EDGE), view.clientHeight - h - EDGE);
    tip.root.dataset.side = 'left';
    tip.root.style.left = `${Math.round(r.left - w - GAP)}px`;
    tip.root.style.top = `${Math.round(top)}px`;
    tip.arrow.style.left = '';
    tip.arrow.style.top = `${Math.round(Math.min(Math.max(middle - top, ARROW_INSET), h - ARROW_INSET))}px`;
    return;
  }

  let side: 'top' | 'bottom' = 'top';
  let top = r.top - h - GAP;
  if (top < EDGE) {
    side = 'bottom';
    top = r.bottom + GAP;
  }
  const center = r.left + r.width / 2;
  const left = Math.min(Math.max(center - w / 2, EDGE), vw - w - EDGE);

  tip.root.dataset.side = side;
  tip.root.style.left = `${Math.round(left)}px`;
  tip.root.style.top = `${Math.round(top)}px`;
  tip.arrow.style.top = '';
  tip.arrow.style.left = `${Math.round(Math.min(Math.max(center - left, ARROW_INSET), w - ARROW_INSET))}px`;
}

function show(el: HTMLElement) {
  const text = el.dataset.frTooltip;
  if (!text || !el.isConnected) return;
  if (anchor && anchor !== el) hide();
  const tip = tipFor(el);
  tip.label.textContent = text;
  place(tip, el);
  tip.root.classList.add('is-visible');
  el.setAttribute('aria-describedby', tip.root.id);
  anchor = el;
}

function hide() {
  clearTimeout(timer);
  if (!anchor) return;
  const tip = tips.get(anchor.getRootNode() as Document | ShadowRoot);
  tip?.root.classList.remove('is-visible');
  anchor.removeAttribute('aria-describedby');
  anchor = null;
  hiddenAt = Date.now();
}

function schedule(el: HTMLElement) {
  clearTimeout(timer);
  const warm = Date.now() - hiddenAt < WARM_WINDOW;
  timer = setTimeout(() => show(el), warm ? WARM_DELAY : SHOW_DELAY);
}

export const vTooltip: Directive<HTMLElement, string | null | undefined> = {
  mounted(el, { value, modifiers }) {
    el.dataset.frTooltip = value ?? '';
    if (modifiers.left) el.dataset.frTooltipSide = 'left';
    const h: Handlers = {
      enter: (e) => {
        if (e.pointerType !== 'touch') schedule(el);
      },
      leave: hide,
      focus: () => {
        if (el.matches(':focus-visible')) schedule(el);
      },
      blur: hide,
      down: hide,
    };
    handlers.set(el, h);
    el.addEventListener('pointerenter', h.enter);
    el.addEventListener('pointerleave', h.leave);
    el.addEventListener('focus', h.focus);
    el.addEventListener('blur', h.blur);
    el.addEventListener('pointerdown', h.down);
  },
  updated(el, { value }) {
    el.dataset.frTooltip = value ?? '';
    if (anchor !== el) return;
    if (value) show(el);
    else hide();
  },
  beforeUnmount(el) {
    if (anchor === el) hide();
    const h = handlers.get(el);
    if (!h) return;
    el.removeEventListener('pointerenter', h.enter);
    el.removeEventListener('pointerleave', h.leave);
    el.removeEventListener('focus', h.focus);
    el.removeEventListener('blur', h.blur);
    el.removeEventListener('pointerdown', h.down);
    handlers.delete(el);
  },
};

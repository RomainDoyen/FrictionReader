import { jsPDF } from 'jspdf';
import type { PublicPath } from 'wxt/browser';
import type { FrictionEntry } from '@/lib/types';
import { hostOf } from '@/lib/text';

/* Couleurs de lib/ui/tokens.css (thème clair). */
const C = {
  text: '#0f172a',
  muted: '#64748b',
  border: '#e2e8f0',
  surface2: '#f8fafc',
  accent: '#4f46e5',
  accentText: '#4338ca',
  accentSoft: '#edecfc',
  accentLine: '#b9b6f6',
} as const;

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BODY_TOP = 18;
const BODY_BOTTOM = 278;
const FOOTER_Y = 286;

const CARD_PAD = 5;
const CARD_GAP = 4;
const CARD_RADIUS = 2.5;
const EXPLAIN_PAD = 3.5;

const PT_TO_MM = 0.3528;

const FONTS = [
  { file: 'dm-sans-regular.ttf', path: '/fonts/dm-sans-regular.ttf', name: 'DMSans' },
  { file: 'dm-sans-medium.ttf', path: '/fonts/dm-sans-medium.ttf', name: 'DMSans-Medium' },
  { file: 'dm-sans-bold.ttf', path: '/fonts/dm-sans-bold.ttf', name: 'DMSans-Bold' },
] as const;

type FontName = (typeof FONTS)[number]['name'];

function lineHeight(sizePt: number, ratio: number): number {
  return sizePt * PT_TO_MM * ratio;
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function fetchBase64(path: PublicPath): Promise<string> {
  const res = await fetch(browser.runtime.getURL(path));
  if (!res.ok) throw new Error(`Ressource introuvable : ${path}`);
  return toBase64(await res.arrayBuffer());
}

class Writer {
  y = BODY_TOP;

  constructor(readonly doc: jsPDF) {}

  font(name: FontName, sizePt: number, color: string) {
    this.doc.setFont(name, 'normal');
    this.doc.setFontSize(sizePt);
    this.doc.setTextColor(color);
  }

  lines(text: string, width: number): string[] {
    return this.doc.splitTextToSize(text, width) as string[];
  }

  /** Une seule ligne, tronquée avec « … » si elle dépasse. */
  ellipsize(text: string, width: number): string {
    if (this.doc.getTextWidth(text) <= width) return text;
    let t = text;
    while (t.length > 1 && this.doc.getTextWidth(`${t}…`) > width) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  }

  newPage() {
    this.doc.addPage();
    this.y = BODY_TOP;
  }
}

function drawHeader(w: Writer, logo: string | null, items: FrictionEntry[]) {
  const { doc } = w;
  const top = BODY_TOP;
  let titleX = MARGIN;
  if (logo) {
    doc.addImage(logo, 'PNG', MARGIN, top, 11, 11);
    titleX = MARGIN + 14;
  }
  w.font('DMSans-Bold', 17, C.text);
  doc.text('Friction Reader', titleX, top + 0.6, { baseline: 'top' });
  w.font('DMSans', 10, C.muted);
  doc.text('Résumé de friction', titleX, top + 7.4, { baseline: 'top' });

  const explained = items.filter((i) => i.explanation).length;
  const pages = new Set(items.map((i) => i.url)).size;
  const date = new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  const stats = [
    `${items.length} friction${items.length > 1 ? 's' : ''}`,
    `${explained} expliquée${explained > 1 ? 's' : ''}`,
    `${pages} page${pages > 1 ? 's' : ''}`,
  ].join(' · ');
  w.font('DMSans', 9, C.muted);
  doc.text(date, PAGE_W - MARGIN, top + 1.6, { baseline: 'top', align: 'right' });
  doc.text(stats, PAGE_W - MARGIN, top + 7.6, { baseline: 'top', align: 'right' });

  const ruleY = top + 16;
  doc.setDrawColor(C.border);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, ruleY, PAGE_W - MARGIN, ruleY);
  doc.setDrawColor(C.accent);
  doc.setLineWidth(0.8);
  doc.line(MARGIN, ruleY, MARGIN + 22, ruleY);

  w.y = ruleY + 8;
}

function drawBadge(w: Writer, label: string, x: number, y: number): number {
  const { doc } = w;
  w.font('DMSans-Bold', 8.5, C.accentText);
  const width = Math.max(doc.getTextWidth(label) + 5, 10);
  const height = 5.6;
  doc.setFillColor(C.accentSoft);
  doc.setDrawColor(C.accentLine);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, width, height, height / 2, height / 2, 'FD');
  doc.text(label, x + width / 2, y + height / 2, { align: 'center', baseline: 'middle' });
  return width;
}

function drawCard(w: Writer, item: FrictionEntry) {
  const { doc } = w;

  w.font('DMSans-Bold', 8.5, C.accentText);
  const badgeLabel = `×${item.score}`;
  const badgeW = Math.max(doc.getTextWidth(badgeLabel) + 5, 10);
  const textX = MARGIN + CARD_PAD + badgeW + 4;
  const textW = PAGE_W - MARGIN - CARD_PAD - textX;

  const quoteLh = lineHeight(11, 1.45);
  w.font('DMSans-Medium', 11, C.text);
  const quote = w.lines(item.text, textW);

  const metaLh = lineHeight(8.5, 1.4);
  w.font('DMSans', 8.5, C.muted);
  const meta = w.ellipsize(`${item.pageTitle || 'Sans titre'} · ${hostOf(item.url)}`, textW);

  const explainLh = lineHeight(10, 1.55);
  const innerW = textW - EXPLAIN_PAD * 2 - 0.7;
  w.font('DMSans', 10, C.text);
  const explanation = item.explanation ? w.lines(item.explanation, innerW) : [];
  const byLh = lineHeight(8, 1.4);

  const headH = quote.length * quoteLh + 1.5 + metaLh;
  const explainH = explanation.length ? 4 + explanation.length * explainLh + EXPLAIN_PAD * 2 + 2.2 + byLh : 0;
  const cardH = CARD_PAD * 2 + headH + explainH;

  // Une carte qui tient sur une page n’est jamais coupée ; une carte plus haute s’écoule sans cadre.
  const fullPage = BODY_BOTTOM - BODY_TOP;
  if (cardH > BODY_BOTTOM - w.y && cardH <= fullPage) w.newPage();
  else if (BODY_BOTTOM - w.y < CARD_PAD * 2 + headH) w.newPage();
  const framed = cardH <= BODY_BOTTOM - w.y;
  const cardTop = w.y;

  let y = cardTop + CARD_PAD;
  drawBadge(w, badgeLabel, MARGIN + CARD_PAD, y - 0.2);

  w.font('DMSans-Medium', 11, C.text);
  quote.forEach((line, i) => doc.text(line, textX, y + i * quoteLh, { baseline: 'top' }));
  y += quote.length * quoteLh + 1.5;

  w.font('DMSans', 8.5, C.muted);
  doc.text(meta, textX, y, { baseline: 'top' });
  doc.link(textX, y, doc.getTextWidth(meta), metaLh, { url: item.url });
  y += metaLh;

  if (explanation.length) {
    y += 4;
    let rest = explanation;
    while (rest.length) {
      if (BODY_BOTTOM - y - EXPLAIN_PAD * 2 < explainLh) {
        w.newPage();
        y = w.y;
      }
      const fit = Math.floor((BODY_BOTTOM - y - EXPLAIN_PAD * 2) / explainLh);
      const chunk = rest.slice(0, fit);
      rest = rest.slice(fit);
      const blockH = chunk.length * explainLh + EXPLAIN_PAD * 2;
      doc.setFillColor(C.surface2);
      doc.rect(textX, y, textW, blockH, 'F');
      doc.setFillColor(C.accent);
      doc.rect(textX, y, 0.7, blockH, 'F');
      w.font('DMSans', 10, C.text);
      chunk.forEach((line, i) =>
        doc.text(line, textX + 0.7 + EXPLAIN_PAD, y + EXPLAIN_PAD + i * explainLh, { baseline: 'top' }),
      );
      y += blockH;
    }
    if (BODY_BOTTOM - y < 2.2 + byLh) {
      w.newPage();
      y = w.y - 2.2;
    }
    y += 2.2;
    w.font('DMSans', 8, C.muted);
    doc.text(w.ellipsize(`Explication · ${item.explanationBy || 'IA'}`, textW), textX, y, { baseline: 'top' });
    y += byLh;
  }

  if (framed) {
    doc.setDrawColor(C.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN, cardTop, CONTENT_W, cardH, CARD_RADIUS, CARD_RADIUS, 'S');
    w.y = cardTop + cardH + CARD_GAP;
  } else {
    w.y = y + CARD_PAD + CARD_GAP;
  }
}

function drawFooters(w: Writer) {
  const { doc } = w;
  const total = doc.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    doc.setPage(page);
    doc.setDrawColor(C.border);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, FOOTER_Y - 3.5, PAGE_W - MARGIN, FOOTER_Y - 3.5);
    w.font('DMSans', 8, C.muted);
    doc.text('Friction Reader · Résumé de friction', MARGIN, FOOTER_Y, { baseline: 'top' });
    doc.text(`Page ${page} / ${total}`, PAGE_W - MARGIN, FOOTER_Y, { baseline: 'top', align: 'right' });
  }
}

export async function exportFrictionsPdf(items: FrictionEntry[]): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: 'Résumé de friction', creator: 'Friction Reader' });

  const fonts = await Promise.all(FONTS.map((f) => fetchBase64(f.path)));
  FONTS.forEach((f, i) => {
    doc.addFileToVFS(f.file, fonts[i]);
    doc.addFont(f.file, f.name, 'normal');
  });
  const logo = await fetchBase64('/icon/128.png')
    .then((b64) => `data:image/png;base64,${b64}`)
    .catch(() => null);

  const w = new Writer(doc);
  drawHeader(w, logo, items);
  for (const item of items) drawCard(w, item);
  drawFooters(w);

  doc.save('resume-de-friction.pdf');
}

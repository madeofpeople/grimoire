import Alpine from 'alpinejs';

/**
 * Alpine.data controller for the chart export drawer.
 *
 * Exports the live astrochart SVG from the panel the drawer sits in. The clone
 * is made self-contained, because a raw `outerHTML` dump is not portable:
 *
 * - CHART_SETTINGS passes colours as `var(--token)` *attribute* values, so the
 *   tokens must be resolved to literals or the strokes vanish outside the app.
 * - The wheel assumes a dark panel (degree labels are painted #eee), so the
 *   background is baked in rather than left transparent.
 * - Tooltip labels already exist as `data-tooltip`; `<title>` makes them native
 *   to the file. They fire when the SVG is a document, inlined, or framed —
 *   not when it is loaded through `<img>`.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

/** --color-panel. See the background note above. */
const BACKGROUND = '#222';
/** Height of the identity band appended above the wheel. */
const HEADER_BAND = 76;
/** Height of the caption band appended below the wheel. */
const CAPTION_BAND = 44;
/** Raster scale for PNG export. */
const PNG_SCALE = 2;
/** Side padding for the header text. */
const HEADER_PADDING = 24;
const FONT_FAMILY = 'system-ui, sans-serif';
/**
 * The app's heading face (styles/_base.scss). It is a webfont, so a standalone
 * file falls back to the system stack unless the viewer has it installed —
 * hence the embedded copy below.
 */
const HEADING_FAMILY = "'Average Sans', system-ui, sans-serif";
/** Latin subset of Average Sans 400 (8 KB), as served by Google Fonts. */
const HEADING_FONT_URL =
  'https://fonts.gstatic.com/s/averagesans/v17/1Ptpg8fLXP2dlAXR-HlJJNJ_AtCb71ka4Q.woff2';

let headingFontData: Promise<string | null> | null = null;

/**
 * The heading webfont as a data URI, so the exported file renders the same
 * anywhere. Cached for the session; a failed fetch just means the system
 * fallback is used.
 */
function loadHeadingFont(): Promise<string | null> {
  headingFontData ??= (async () => {
    try {
      const response = await fetch(HEADING_FONT_URL);
      if (!response.ok) return null;
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return `data:font/woff2;base64,${btoa(binary)}`;
    } catch {
      return null;
    }
  })();
  return headingFontData;
}

/** Attributes that may carry a `var(--token)` reference. */
const COLOR_ATTRS = ['fill', 'stroke', 'stop-color', 'flood-color', 'color'];

const CHART_TYPE_LABELS: Record<string, string> = {
  natal: 'Natal',
  transit: 'Transit',
  biwheel: 'Biwheel',
  trail: 'Trail',
  ephemeris: 'Ephemeris',
  table: 'Natal Table',
};

const tokenCache = new Map<string, string>();

/** Resolve `var(--token)` (with an optional fallback) against the document. */
function resolveColor(value: string): string {
  const match = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+?)\s*)?\)$/.exec(value.trim());
  if (!match) return value;
  const [, token, fallback] = match;
  let resolved = tokenCache.get(token);
  if (resolved === undefined) {
    resolved = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
    tokenCache.set(token, resolved);
  }
  return resolved || fallback || value;
}

/** The chart-type panel that owns the drawer. */
function panelOf(element: HTMLElement | undefined): HTMLElement | null {
  return element?.closest('.chart-type-panel') ?? null;
}

/** `chart-panel-biwheel` -> `biwheel`. */
function chartTypeOf(panel: HTMLElement): string {
  return panel.id.replace(/^chart-panel-/, '') || 'chart';
}

/** Person · chart type · observation time, as shown in the panel header. */
function captionParts(panel: HTMLElement): { name: string; type: string; time: string } {
  const store = Alpine.store('chartPerson') as { current?: { name?: string } } | undefined;
  return {
    name: store?.current?.name ?? '',
    type: CHART_TYPE_LABELS[chartTypeOf(panel)] ?? '',
    time: panel.querySelector('.biwheel-time')?.textContent?.trim() ?? '',
  };
}

/**
 * The identity block above the chart-type tabs: name plus birth data line.
 * It is shared by every panel, so it is read from the document rather than the
 * panel the drawer sits in.
 */
function headerParts(): { name: string; birthLine: string } {
  const header = document.querySelector('.chart-person-header');
  return {
    name: header?.querySelector('h2')?.textContent?.trim() ?? '',
    birthLine: header?.querySelector('p')?.textContent?.trim() ?? '',
  };
}

/**
 * Shrink, then truncate, so a long birth line stays inside the band. SVG text
 * does not wrap, and the line carries the city and timezone.
 */
function fitText(
  text: string,
  maxWidth: number,
  fontSize: number,
  family: string = FONT_FAMILY,
): { text: string; fontSize: number } {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return { text, fontSize };

  let size = fontSize;
  context.font = `${size}px ${family}`;
  while (size > 10 && context.measureText(text).width > maxWidth) {
    size -= 1;
    context.font = `${size}px ${family}`;
  }
  if (context.measureText(text).width <= maxWidth) return { text, fontSize: size };

  let truncated = text;
  while (truncated.length > 1 && context.measureText(`${truncated}…`).width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return { text: `${truncated}…`, fontSize: size };
}

interface TextStyle {
  fontSize: number;
  fill: string;
  family?: string;
  weight?: number;
  anchor?: 'start' | 'middle';
}

function textElement(content: string, x: number, y: number, style: TextStyle): SVGTextElement {
  const text = document.createElementNS(SVG_NS, 'text');
  text.setAttribute('x', String(x));
  text.setAttribute('y', String(y));
  text.setAttribute('text-anchor', style.anchor ?? 'start');
  text.setAttribute('font-family', style.family ?? FONT_FAMILY);
  text.setAttribute('font-size', String(style.fontSize));
  if (style.weight) text.setAttribute('font-weight', String(style.weight));
  text.setAttribute('fill', style.fill);
  text.textContent = content;
  return text;
}

/** A self-contained SVG document for the given live chart. */
function serializeChart(
  svg: SVGSVGElement,
  header: { name: string; birthLine: string },
  caption: string,
  headingFont: string | null,
): { svgText: string; width: number; height: number } {
  const clone = svg.cloneNode(true) as SVGSVGElement;

  for (const element of [clone, ...Array.from(clone.querySelectorAll('*'))]) {
    for (const attr of COLOR_ATTRS) {
      const value = element.getAttribute(attr);
      if (value?.includes('var(')) element.setAttribute(attr, resolveColor(value));
    }
  }

  // Tooltip text is already built by bodyLabel()/aspectLabel(); promote it to a
  // native <title> so the file carries its own labels.
  for (const element of Array.from(clone.querySelectorAll('[data-tooltip]'))) {
    const title = document.createElementNS(SVG_NS, 'title');
    title.textContent = element.getAttribute('data-tooltip') ?? '';
    element.prepend(title);
    element.removeAttribute('data-tooltip');
  }

  // The transparent twins exist only to widen the hover target in the app.
  for (const hit of Array.from(clone.querySelectorAll('line[stroke="transparent"]'))) {
    hit.remove();
  }

  const width = Number(svg.getAttribute('width')) || 640;
  const height = Number(svg.getAttribute('height')) || 640;
  const headerHeight = header.name || header.birthLine ? HEADER_BAND : 0;
  const captionHeight = caption ? CAPTION_BAND : 0;
  const total = height + headerHeight + captionHeight;

  // Shift the wheel below the header band in one transform rather than
  // rewriting every child's coordinates.
  if (headerHeight) {
    const group = document.createElementNS(SVG_NS, 'g');
    group.setAttribute('transform', `translate(0, ${headerHeight})`);
    while (clone.firstChild) group.append(clone.firstChild);
    clone.append(group);
  }

  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('xmlns:xlink', XLINK_NS);
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(total));
  clone.setAttribute('viewBox', `0 0 ${width} ${total}`);

  const background = document.createElementNS(SVG_NS, 'rect');
  background.setAttribute('width', String(width));
  background.setAttribute('height', String(total));
  background.setAttribute('fill', BACKGROUND);
  clone.prepend(background);

  // Carry the heading face with the file, so the name is not left to whatever
  // the viewer happens to have installed.
  if (headingFont) {
    const style = document.createElementNS(SVG_NS, 'style');
    style.textContent = `@font-face{font-family:'Average Sans';font-style:normal;font-weight:400;src:url(${headingFont}) format('woff2');}`;
    clone.prepend(style);
  }

  if (headerHeight) {
    const maxWidth = width - HEADER_PADDING * 2;
    // Mirrors .chart-person-header: h2 is 'Average Sans' 400 at --font-size-heading
    // (27px), the birth line is --font-size-description (16px). Both inherit
    // --color-text / --color-hint, which are the same #dedede.
    if (header.name) {
      const name = fitText(header.name, maxWidth, 27, HEADING_FAMILY);
      clone.append(
        textElement(name.text, HEADER_PADDING, 36, {
          fontSize: name.fontSize,
          fill: '#dedede',
          family: HEADING_FAMILY,
          weight: 400,
        }),
      );
    }
    if (header.birthLine) {
      const line = fitText(header.birthLine, maxWidth, 16);
      clone.append(textElement(line.text, HEADER_PADDING, 64, { fontSize: line.fontSize, fill: '#dedede' }));
    }
  }

  if (caption) {
    // .biwheel-time is unstyled in the app, so it inherits 16px #dedede.
    clone.append(
      textElement(caption, width / 2, headerHeight + height + CAPTION_BAND / 2 + 5, {
        fontSize: 16,
        fill: '#dedede',
        anchor: 'middle',
      }),
    );
  }

  return {
    svgText: `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`,
    width,
    height: total,
  };
}

/** Rasterise an SVG document at PNG_SCALE. */
async function toPngBlob(svgText: string, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const canvas = document.createElement('canvas');
    canvas.width = width * PNG_SCALE;
    canvas.height = height * PNG_SCALE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))),
        'image/png',
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoking in the same tick can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * The chart types the embed route can serve. Trail and ephemeris also need the
 * positions/stations endpoints, which the inlined bundle does not carry.
 */
const EMBEDDABLE_TYPES = ['natal', 'transit', 'biwheel'];

/**
 * Mint the iframe URL for the chart in this panel. Signing happens server-side —
 * the secret never reaches the browser — so this posts the current state and
 * copies whatever URL comes back.
 */
async function mintEmbedUrl(panel: HTMLElement): Promise<{ url?: string; error?: string }> {
  const params = new URL(window.location.href).searchParams;
  // The URL is the canonical source, but the store is what is actually on
  // screen: a person can be selected before the URL write lands.
  const store = Alpine.store('chartPerson') as { current?: { id?: string } } | undefined;
  const person = params.get('person') ?? store?.current?.id ?? null;
  if (!person) return { error: 'Select a person first.' };

  const response = await fetch('/api/embed-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      person,
      chart_type: chartTypeOf(panel),
      date: params.get('date') ?? undefined,
      place: params.get('place') ?? undefined,
      house_system: params.get('house_system') ?? undefined,
    }),
    credentials: 'include',
  });

  const result = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!response.ok || !result?.url) {
    return { error: result?.error ?? 'Could not create the embed link.' };
  }
  return { url: result.url };
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through: the Clipboard API needs a secure context, and a LAN host
    // served over plain http does not have one.
  }

  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;top:-1000px;opacity:0;';
  document.body.append(area);
  area.select();
  let copied = false;
  try {
    // execCommand is deprecated but remains the fallback when the async
    // Clipboard API is unavailable.
    copied = (document as unknown as { execCommand: (commandId: string) => boolean }).execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

interface ChartExportComponent {
  open: boolean;
  busy: boolean;
  copied: boolean;
  error: string;
  /** Injected by Alpine. */
  $el?: HTMLElement;
  toggle(): void;
  close(): void;
  downloadSvg(): Promise<void>;
  downloadPng(): Promise<void>;
  copyEmbed(): Promise<void>;
  canEmbed(): boolean;
  exportAs(format: 'svg' | 'png'): Promise<void>;
}

export function chartExport(): ChartExportComponent {
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;

  return {
    open: false,
    busy: false,
    copied: false,
    error: '',

    toggle(): void {
      this.open = !this.open;
      if (this.open) this.error = '';
    },

    close(): void {
      this.open = false;
      this.copied = false;
    },

    async downloadSvg(): Promise<void> {
      await this.exportAs('svg');
    },

    async downloadPng(): Promise<void> {
      await this.exportAs('png');
    },

    async copyEmbed(): Promise<void> {
      const panel = panelOf(this.$el);
      if (!panel) {
        this.error = 'The chart is still rendering.';
        return;
      }

      this.error = '';
      const { url, error } = await mintEmbedUrl(panel);
      if (!url) {
        this.error = error ?? 'Could not create the embed link.';
        return;
      }
      if (!(await copyText(url))) {
        this.error = 'Could not copy the embed URL.';
        return;
      }

      // The menu stays open so the confirmation is visible.
      this.copied = true;
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => { this.copied = false; }, 1500);
    },

    canEmbed(): boolean {
      // An embed page has no session and no person param, so it cannot mint one.
      if (document.getElementById('embed-bundle')) return false;
      const panel = panelOf(this.$el);
      return panel ? EMBEDDABLE_TYPES.includes(chartTypeOf(panel)) : false;
    },

    async exportAs(format: 'svg' | 'png'): Promise<void> {
      const panel = panelOf(this.$el);
      const svg = panel?.querySelector('svg');
      if (!panel || !svg) {
        this.error = 'The chart is still rendering.';
        return;
      }

      this.busy = true;
      this.error = '';
      try {
        const { name, type, time } = captionParts(panel);
        // The footer names what the chart shows; the header already names who.
        const caption = [type, time].filter(Boolean).join(' · ');
        const { svgText, width, height } = serializeChart(svg, headerParts(), caption, await loadHeadingFont());
        const filename = `hugewitch-${chartTypeOf(panel)}-${slug([name, time].filter(Boolean).join(' ')) || 'chart'}`;

        if (format === 'svg') {
          download(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }), `${filename}.svg`);
        } else {
          download(await toPngBlob(svgText, width, height), `${filename}.png`);
        }
        this.close();
      } catch (error) {
        console.error('Chart export failed:', error);
        this.error = 'Export failed. Try again.';
      } finally {
        this.busy = false;
      }
    },
  };
}

Alpine.data('chartExport', chartExport);

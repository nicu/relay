/**
 * The theme's background (preferences `darkBackground`, `lightBackground`):
 * one colour per mode, from which tokens.css derives every surface in
 * OKLCH. This module is the same ramp in numbers, for the window's
 * background before the renderer paints, the contrast tests, and the
 * one-time move from `surfaces` (docs/plans/single-theme.md).
 *
 * The steps are today's (Graphite's and Paper's), measured in OKLab's
 * perceptual lightness `Lr` (Ottosson's toe, as Okhsl uses) from the
 * picked colour, on its hue and chroma: OKLab's own `L` crowds every step
 * together near black, so pure black would draw lines and hovers nobody
 * can see. Dark measures from `--desk` (the deepest surface), stepping
 * lighter; Light from the page (`--area`), stepping darker, the white
 * surfaces above it lightening to white.
 */

export type BackgroundMode = 'dark' | 'light';

export type Oklch = { l: number; c: number; h: number };

// Ottosson's toe: Lr = toe(L), close to CIELAB's L* near black.
const K1 = 0.206;
const K2 = 0.03;
const K3 = (1 + K1) / (1 + K2);

export function toe(l: number) {
  const x = K3 * l - K1;
  return 0.5 * (x + Math.sqrt(x * x + 4 * K2 * K3 * l));
}

export function toeInverse(lr: number) {
  return (lr * (lr + K1)) / (K3 * (lr + K2));
}

/** A surface: today's lightness and chroma in the mode's default. */
type Step = { l: number; c: number };

/**
 * Where each mode measures from: its default background's lightness and
 * chroma on Graphite's cool grey (hue 286), and how far a picked colour
 * may go before text loses its contrast (in `Lr`).
 */
export const ANCHOR: Record<
  BackgroundMode,
  Step & { h: number; lrMin: number; lrMax: number }
> = {
  dark: { l: 0.183, c: 0.002, h: 286, lrMin: 0, lrMax: 0.1 },
  light: { l: 0.988, c: 0.0013, h: 286, lrMin: 0.93, lrMax: 1 },
};

/** Text and accent-free tones: their lightness held, leaning to the hue. */
export const LEAN_MAX = 0.012;

/** Surfaces that step from the background (tokens.css, per mode). */
export const SURFACES: Record<BackgroundMode, Record<string, Step>> = {
  dark: {
    desk: { l: 0.183, c: 0.002 },
    sep: { l: 0.201, c: 0.002 },
    win: { l: 0.236, c: 0.0038 },
    side: { l: 0.257, c: 0.0037 },
    area: { l: 0.282, c: 0.0036 },
    region: { l: 0.306, c: 0.0053 },
    card: { l: 0.314, c: 0.0053 },
    hover: { l: 0.31, c: 0.0053 },
    widget: { l: 0.358, c: 0.0068 },
    'widget-hi': { l: 0.396, c: 0.0083 },
    pop: { l: 0.318, c: 0.0053 },
    line: { l: 0.326, c: 0.0052 },
    'heat-empty': { l: 0.319, c: 0.007 },
    'pop-foot': { l: 0.29, c: 0.0054 },
  },
  light: {
    desk: { l: 0.896, c: 0.0054 },
    win: { l: 0.944, c: 0.004 },
    side: { l: 0.959, c: 0.0027 },
    area: { l: 0.988, c: 0.0013 },
    hover: { l: 0.962, c: 0.0027 },
    wline: { l: 0.884, c: 0.0068 },
    line: { l: 0.935, c: 0.004 },
    'pop-foot': { l: 0.974, c: 0.0026 },
  },
};

/**
 * Light's white surfaces: white on Paper (and on White), a step lighter
 * than the page on a tinted one.
 */
export const LIGHT_WHITES = ['region', 'card', 'widget', 'pop'] as const;

/** Text: its lightness held, leaning to the background's hue. */
export const TEXT: Record<BackgroundMode, Record<string, Step>> = {
  dark: {
    text: { l: 0.932, c: 0.0027 },
    muted: { l: 0.721, c: 0.0086 },
    faint: { l: 0.7, c: 0.0103 },
  },
  light: {
    text: { l: 0.224, c: 0.0077 },
    muted: { l: 0.456, c: 0.0129 },
    faint: { l: 0.49, c: 0.0125 },
  },
};

/** The background's `Lr`, within what keeps text readable. */
export function backgroundLr(mode: BackgroundMode, l: number) {
  const { lrMin, lrMax } = ANCHOR[mode];
  return Math.min(lrMax, Math.max(lrMin, toe(l)));
}

/** How far a surface is from the background, in `Lr` and chroma. */
export function surfaceOffset(mode: BackgroundMode, step: Step) {
  const anchor = ANCHOR[mode];
  return { dl: toe(step.l) - toe(anchor.l), dc: step.c - anchor.c };
}

/** Light's white surfaces: past white, so Paper's are white exactly. */
export const LIGHT_WHITE_OFFSET = { dl: 1 - toe(0.988) + 0.002, dc: -0.0013 };

/** Contrast's default (preference `contrast`): Graphite's and Paper's steps. */
export const DEFAULT_CONTRAST = 50;

/**
 * How far surfaces step from the background at a contrast (0 to 100):
 * 0.4 to 1.6 times the default steps (tokens.css `--k`).
 */
export const contrastFactor = (contrast: number) =>
  0.4 + Math.min(100, Math.max(0, contrast)) * 0.012;

/** Every surface and text tone of a mode, from its background and contrast. */
export function backgroundRamp(
  mode: BackgroundMode,
  background: string,
  contrast = DEFAULT_CONTRAST,
): Record<string, Oklch> {
  const k = contrastFactor(contrast);
  const bg = hexToOklch(background);
  const lr = backgroundLr(mode, bg.l);
  const c0 = ANCHOR[mode].c;
  const lean = Math.min(LEAN_MAX, Math.max(0, bg.c - c0));
  // A grey (pure black, white) keeps its tones grey: what Graphite's and
  // Paper's tiny chroma adds fades out below theirs.
  const tint = Math.min(1, bg.c / c0);
  const ramp: Record<string, Oklch> = {};
  const step = (dl: number, dc: number): Oklch => ({
    l: toeInverse(Math.min(1, Math.max(0, lr + dl))),
    c: Math.max(0, bg.c + dc * tint),
    h: bg.h,
  });
  for (const [name, surface] of Object.entries(SURFACES[mode])) {
    const { dl, dc } = surfaceOffset(mode, surface);
    ramp[name] = step(dl * k, dc);
  }
  if (mode === 'light') {
    for (const name of LIGHT_WHITES) {
      ramp[name] = step(LIGHT_WHITE_OFFSET.dl, LIGHT_WHITE_OFFSET.dc);
    }
  }
  // Above the default contrast, quieter text moves away from the
  // background too (tokens.css's muted and faint).
  const away = Math.max(0, k - 1) * (mode === 'dark' ? 1 : -1);
  const push: Record<string, number> = { muted: 0.1, faint: 0.12 };
  for (const [name, text] of Object.entries(TEXT[mode])) {
    const l = text.l + away * (push[name] ?? 0);
    ramp[name] = { l, c: text.c * tint + lean, h: bg.h };
  }
  return ramp;
}

/** A background to pick: its name and colour. */
export type BackgroundPreset = { name: string; value: string };

/**
 * Presets per mode. Graphite and Paper are the theme before backgrounds
 * could be picked (Graphite's `--desk`, Paper's page), and the defaults.
 */
export const BACKGROUND_PRESETS: Record<BackgroundMode, BackgroundPreset[]> = {
  dark: [
    { name: 'Pure black', value: '#000000' },
    { name: 'Midnight', value: '#08090a' },
    { name: 'Graphite', value: '#121213' },
    // Lilac's dusk: a deep violet, the one with colour.
    { name: 'Plum', value: '#15101c' },
  ],
  light: [
    { name: 'Paper', value: '#fbfbfc' },
    // Pastels: the page tinted, its sidebar and panels a deeper tint.
    { name: 'Blush', value: '#fdf1f1' },
    { name: 'Mint', value: '#f0f9f3' },
    { name: 'Lilac', value: '#f6f2fd' },
  ],
};

/**
 * The theme after a mode's background is picked: that mode, so the pick
 * shows; Match system stays while the system already shows it.
 */
export function themeForBackground(
  theme: 'system' | 'light' | 'dark' | 'custom',
  mode: BackgroundMode,
  systemMode: BackgroundMode,
) {
  return theme === 'system' && systemMode === mode ? 'system' : mode;
}

/**
 * The custom window frame's colours (preference `frameBackground`): dark
 * and light ones, and a few with colour, as Linear's sidebar themes. Its
 * text and icons follow whichever is picked (tokens.css `.frame`).
 */
export const FRAME_PRESETS: BackgroundPreset[] = [
  { name: 'Charcoal', value: '#18181b' },
  { name: 'Slate', value: '#26272b' },
  { name: 'Ink', value: '#161b26' },
  { name: 'Fog', value: '#e8e8ec' },
  { name: 'Lavender', value: '#888ec0' },
  { name: 'Peach', value: '#ffb599' },
  { name: 'Sage', value: '#a9c4a2' },
];

/**
 * How far the window's frame (title row, sidebar, status bar) sits under
 * the sidebar's tone, in OKLab's `L` at the default contrast (tokens.css
 * `--frame-step`): none, so it is the sidebar's own tone as the old
 * Graphite drew it, unless the right panel is Darker (preference
 * `panelTone`), which would match it: then a step under, so the panel
 * reads above it.
 */
export const FRAME_STEP = 0.02;

export const frameStep = (panelTone: 'darker' | 'same' | 'lighter') =>
  panelTone === 'darker' ? FRAME_STEP : 0;

/**
 * Where a colour turns from light text to dark (OKLab `L`): a custom page
 * at or past it takes Light's tones, under it Dark's; text on a custom
 * frame flips at the same point (tokens.css `--custom-ink`, the frame's
 * `--text`).
 */
export const INK_FLIP_L = 0.62;

/** The mode a custom page's colour reads as: light at or past `INK_FLIP_L`. */
export function customMode(background: string): BackgroundMode {
  return hexToOklch(background).l >= INK_FLIP_L ? 'light' : 'dark';
}

export const DEFAULT_BACKGROUND: Record<BackgroundMode, string> = {
  dark: '#121213',
  light: '#fbfbfc',
};

/** `#rrggbb`, lower case, or null. */
export function normalizeHex(value: unknown): string | null {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : null;
}

/** A colour typed: `#rrggbb` or `rrggbb`, any case, as `#rrggbb`; or null. */
export function parseHex(typed: string): string | null {
  const trimmed = typed.trim();
  return normalizeHex(trimmed.startsWith('#') ? trimmed : `#${trimmed}`);
}

/**
 * The surfaces before backgrounds (preference `surfaces`) as each mode's
 * background: neutral is Graphite and Paper; warm leaned Graphite's and
 * Paper's tones 0.012 toward the colour's hue turned a third of the way to
 * Clay's cream; tinted leaned them 0.009 to the colour's own hue.
 */
export function backgroundsFromSurfaces(
  surfaces: unknown,
  seed: string,
): Record<BackgroundMode, string> {
  if (surfaces !== 'warm' && surfaces !== 'tinted') return DEFAULT_BACKGROUND;
  const colour = hexToOklch(seed);
  const hue =
    surfaces === 'warm'
      ? mixHue(colour, { l: 0.5, c: 0.05, h: 70 }, 0.35)
      : colour.h;
  const lean = surfaces === 'warm' ? 0.012 : 0.009;
  const at = (mode: BackgroundMode) =>
    oklchToHex({ l: ANCHOR[mode].l, c: ANCHOR[mode].c + lean, h: hue });
  return { dark: at('dark'), light: at('light') };
}

/** `color-mix(in oklch, a, b share)`'s hue: the shorter way round. */
function mixHue(a: Oklch, b: Oklch, share: number) {
  // A grey has no hue (CSS's powerless hue): the other's stands.
  if (a.c < 1e-4) return b.h;
  if (b.c < 1e-4) return a.h;
  let delta = b.h - a.h;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return (((a.h + delta * share) % 360) + 360) % 360;
}

// sRGB <-> OKLab (Ottosson), as CSS Color 4 converts them.

function toLinear(v: number) {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function fromLinear(v: number) {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

export function hexToOklch(hex: string): Oklch {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    toLinear(v / 255),
  );
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const c = Math.hypot(A, B);
  const h = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { l: L, c, h };
}

/** sRGB channels 0..1, clipped to the gamut. */
export function oklchToRgb({ l: L, c, h }: Oklch): [number, number, number] {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return linear.map((v) => Math.min(1, Math.max(0, fromLinear(v)))) as [
    number,
    number,
    number,
  ];
}

export function oklchToHex(colour: Oklch) {
  return `#${oklchToRgb(colour)
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** WCAG 2's contrast ratio of two colours. */
export function contrast(a: Oklch, b: Oklch) {
  const luminance = (colour: Oklch) => {
    const [r, g, b] = oklchToRgb(colour).map(toLinear);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

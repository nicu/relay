import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ANCHOR,
  BACKGROUND_PRESETS,
  backgroundRamp,
  backgroundsFromSurfaces,
  contrast,
  DEFAULT_BACKGROUND,
  FRAME_STEP,
  frameStep,
  hexToOklch,
  oklchToHex,
  oklchToRgb,
  parseHex,
  SURFACES,
  TEXT,
  themeForBackground,
  toe,
  type BackgroundMode,
  type Oklch,
} from '../background';
import { normalizePreferences } from '../settings';

const MODES: BackgroundMode[] = ['dark', 'light'];

/** tokens.css's statuses (the same in every background). */
const STATUS: Record<BackgroundMode, Record<string, string>> = {
  dark: { ok: '#4cb782', bad: '#eb5757', rev: '#9b87e0', info: '#e2b93b' },
  light: { ok: '#2f8a5b', bad: '#c93c3c', rev: '#6a54b8', info: '#a47a06' },
};

/** tokens.css's accent text on the page (`--sel-ink`) for a colour. */
function selInk(mode: BackgroundMode, seed: string): Oklch {
  const { l, c, h } = hexToOklch(seed);
  return mode === 'dark'
    ? { l: Math.max(l, 0.764), c: Math.min(c, 0.106), h }
    : { l: Math.min(l, 0.481), c: Math.min(c, 0.17), h };
}

/** Where text sits: the panels, the page and what's raised on it. */
const READ_ON: Record<BackgroundMode, string[]> = {
  dark: ['side', 'area', 'region', 'card', 'pop'],
  light: ['win', 'side', 'area', 'hover', 'region', 'card', 'pop'],
};

/** Neighbours that must look apart, even on pure black or white. */
const APART: [string, string][] = [
  ['side', 'area'],
  ['area', 'hover'],
  ['area', 'line'],
  ['desk', 'side'],
];

function channelGap(a: Oklch, b: Oklch) {
  const [x, y] = [oklchToRgb(a), oklchToRgb(b)];
  return Math.max(...x.map((v, i) => Math.abs(v - y[i]) * 255));
}

const everyPreset = MODES.flatMap((mode) =>
  BACKGROUND_PRESETS[mode].map((preset) => ({ mode, ...preset })),
);

describe('the background ramp', () => {
  it('reproduces Graphite and Paper exactly with the defaults', () => {
    for (const mode of MODES) {
      const ramp = backgroundRamp(mode, DEFAULT_BACKGROUND[mode]);
      for (const [name, step] of Object.entries({
        ...SURFACES[mode],
        ...TEXT[mode],
      })) {
        expect(oklchToHex(ramp[name]), `${mode} --${name}`).toBe(
          oklchToHex({ l: step.l, c: step.c, h: ANCHOR[mode].h }),
        );
      }
    }
    // Paper's raised surfaces stay white.
    const paper = backgroundRamp('light', DEFAULT_BACKGROUND.light);
    for (const name of ['region', 'card', 'widget', 'pop']) {
      expect(oklchToHex(paper[name])).toBe('#ffffff');
    }
  });

  it('names Graphite and Paper among the presets, as the defaults', () => {
    expect(BACKGROUND_PRESETS.dark).toContainEqual({
      name: 'Graphite',
      value: DEFAULT_BACKGROUND.dark,
    });
    expect(BACKGROUND_PRESETS.light).toContainEqual({
      name: 'Paper',
      value: DEFAULT_BACKGROUND.light,
    });
  });

  it('starts Dark at the colour picked: pure black is black', () => {
    expect(oklchToHex(backgroundRamp('dark', '#000000').desk)).toBe('#000000');
    expect(oklchToHex(backgroundRamp('dark', '#08090a').desk)).toBe('#08090a');
    expect(oklchToHex(backgroundRamp('light', '#ffffff').area)).toBe('#ffffff');
  });

  it('keeps a grey background grey', () => {
    for (const [mode, hex] of [
      ['dark', '#000000'],
      ['light', '#ffffff'],
    ] as const) {
      for (const [name, tone] of Object.entries(backgroundRamp(mode, hex))) {
        const [r, g, b] = oklchToHex(tone).match(/\w\w/g) ?? [];
        expect(new Set([r, g, b]).size, `${mode} --${name}`).toBe(1);
      }
    }
  });

  it.each(everyPreset)(
    '$mode $name: surfaces step the same way and stay apart',
    ({ mode, value }) => {
      const ramp = backgroundRamp(mode, value);
      // Dark steps lighter from the desk; Light darker from the page.
      const lr = (name: string) => toe(ramp[name].l);
      if (mode === 'dark') {
        expect(lr('desk')).toBeLessThan(lr('side'));
        expect(lr('side')).toBeLessThan(lr('area'));
        expect(lr('area')).toBeLessThan(lr('card'));
      } else {
        expect(lr('desk')).toBeLessThan(lr('side'));
        expect(lr('side')).toBeLessThan(lr('area'));
        expect(lr('area')).toBeLessThanOrEqual(lr('card'));
      }
      for (const [a, b] of APART) {
        expect(channelGap(ramp[a], ramp[b]), `${a} / ${b}`).toBeGreaterThan(4);
      }
    },
  );

  it.each(everyPreset)(
    '$mode $name: text, statuses and the accent keep their contrast',
    ({ mode, value }) => {
      const ramp = backgroundRamp(mode, value);
      for (const surface of READ_ON[mode]) {
        const on = ramp[surface];
        for (const text of ['text', 'muted', 'faint']) {
          expect(
            contrast(ramp[text], on),
            `${text} on ${surface}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(ramp.text, on)).toBeGreaterThanOrEqual(10);
        expect(
          contrast(selInk(mode, '#5e6ad2'), on),
          `accent text on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
        for (const [status, hex] of Object.entries(STATUS[mode])) {
          expect(
            contrast(hexToOklch(hex), on),
            `${status} on ${surface}`,
          ).toBeGreaterThanOrEqual(3);
        }
      }
    },
  );

  it('keeps text readable at any contrast, on every preset', () => {
    for (const mode of MODES) {
      for (const { value } of BACKGROUND_PRESETS[mode]) {
        for (const level of [0, 100]) {
          const ramp = backgroundRamp(mode, value, level);
          for (const surface of READ_ON[mode]) {
            for (const text of ['text', 'muted', 'faint']) {
              expect(
                contrast(ramp[text], ramp[surface]),
                `${mode} ${value} at ${level}: ${text} on ${surface}`,
              ).toBeGreaterThanOrEqual(4.5);
            }
          }
        }
      }
    }
  });

  it('steps further from the background as contrast rises', () => {
    const gap = (level: number) =>
      backgroundRamp('dark', '#121213', level).widget.l -
      backgroundRamp('dark', '#121213', level).desk.l;
    expect(gap(0)).toBeLessThan(gap(50));
    expect(gap(50)).toBeLessThan(gap(100));
  });

  it('keeps text readable on any colour typed, however light or dark', () => {
    for (const [mode, hex] of [
      ['dark', '#ffffff'],
      ['dark', '#808080'],
      ['dark', '#3a1f5c'],
      ['light', '#000000'],
      ['light', '#808080'],
      ['light', '#e8d9b0'],
    ] as const) {
      const ramp = backgroundRamp(mode, hex);
      for (const surface of READ_ON[mode]) {
        for (const text of ['text', 'muted', 'faint']) {
          expect(
            contrast(ramp[text], ramp[surface]),
            `${mode} ${hex}: ${text} on ${surface}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});

/** Each surface's declaration in tokens.css, as the ramp's numbers make it, up to its alpha. */
function declaration(mode: BackgroundMode, name: string, l: number, c: number) {
  const n = (v: number) => Number(v.toFixed(4)).toString();
  const plus = (v: number) =>
    Math.abs(v) < 5e-5 ? '' : v < 0 ? `-${n(-v)}` : `+${n(v)}`;
  const anchor = ANCHOR[mode];
  const dl = toe(l) - toe(anchor.l);
  const dc = c - anchor.c;
  // Each step scaled by contrast (`--k`).
  const y = `(l${dl < 0 ? '-' : '+'}${n(Math.abs(dl))}*var(--k))`;
  const lightness =
    Math.abs(dl) < 5e-5
      ? 'calc(l*(l+0.206)/(1.170874*(l+0.03)))'
      : `calc(${y}*(${y}+0.206)/(1.170874*(${y}+0.03)))`;
  const chroma =
    Math.abs(dc) < 5e-5 ? 'c' : `max(0,c${plus(dc)}*min(1,c/${n(anchor.c)}))`;
  return `--${name}:oklch(fromvar(--bg-lr)${lightness}${chroma}h`;
}

/** A page's surface may see through it (Glass page: `/ var(--page-alpha)`). */
const ENDS = [');', '/var(--page-alpha));'];

describe('tokens.css', () => {
  const css = readFileSync(
    path.join(__dirname, '../../renderer/styles/tokens.css'),
    'utf8',
  ).replace(/\s+/g, '');

  it('derives each surface with the ramp’s steps', () => {
    for (const mode of MODES) {
      for (const [name, step] of Object.entries(SURFACES[mode])) {
        const made = declaration(mode, name, step.l, step.c);
        expect(
          ENDS.some((end) => css.includes(made + end)),
          `${mode} --${name}: ${made}…`,
        ).toBe(true);
      }
    }
  });

  it('declares each custom property once per rule (a second would win silently)', () => {
    const source = readFileSync(
      path.join(__dirname, '../../renderer/styles/tokens.css'),
      'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '');
    // Each innermost rule's own declarations.
    const blocks = source.match(/\{[^{}]*\}/g) ?? [];
    for (const block of blocks) {
      const names = [...block.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
      const twice = names.filter((n, i) => names.indexOf(n) !== i);
      expect(twice, block.slice(0, 60)).toEqual([]);
    }
  });

  it('keeps the background where the ramp clamps it', () => {
    expect(css).toContain(`--bg-dark-lr:oklch(fromvar(--bg-dark)clamp(0,`);
    expect(css).toContain(`,${ANCHOR.dark.lrMax})ch);`);
    expect(css).toContain(
      `--bg-light-lr:oklch(fromvar(--bg-light)clamp(${ANCHOR.light.lrMin},`,
    );
    expect(css).toContain(`--bg-dark:${DEFAULT_BACKGROUND.dark};`);
    expect(css).toContain(`--bg-light:${DEFAULT_BACKGROUND.light};`);
  });
});

describe('the window frame', () => {
  it('is the sidebar’s own tone, as the old Graphite drew it, and a step under it while the right panel is Darker', () => {
    const graphite = backgroundRamp('dark', '#121213');
    const frame = (tone: 'darker' | 'same' | 'lighter') =>
      oklchToHex({ ...graphite.side, l: graphite.side.l - frameStep(tone) });
    expect(frame('same')).toBe('#232325');
    expect(frame('lighter')).toBe('#232325');
    expect(frame('darker')).toBe('#1e1e20');
  });

  it('takes its step from tokens.css’s --frame-step, none by default', () => {
    const css = readFileSync(
      path.join(__dirname, '../../renderer/styles/tokens.css'),
      'utf8',
    ).replace(/\s+/g, '');
    expect(css).toContain(
      '--frame:oklch(fromvar(--side)calc(l-var(--frame-step,0)*var(--k))ch);',
    );
    expect(FRAME_STEP).toBe(0.02);
  });
});

describe('surfaces before backgrounds', () => {
  // What tokens.css drew for warm and tinted: Graphite's and Paper's tones,
  // leaned 0.012 (warm) or 0.009 (tinted) on the surfaces' hue.
  function before(
    mode: BackgroundMode,
    surfaces: 'warm' | 'tinted',
    seed: string,
    name: string,
  ) {
    const step = { ...SURFACES[mode], ...TEXT[mode] }[name];
    const lean = surfaces === 'warm' ? 0.012 : 0.009;
    const hue = hexToOklch(
      backgroundsFromSurfaces(surfaces, seed)[
        mode === 'dark' ? 'dark' : 'light'
      ],
    ).h;
    return { l: step.l, c: step.c + lean, h: hue };
  }

  it('reads neutral (and nothing) as Graphite and Paper', () => {
    expect(backgroundsFromSurfaces('neutral', '#8ee3b9')).toEqual(
      DEFAULT_BACKGROUND,
    );
    expect(backgroundsFromSurfaces(undefined, '#5e6ad2')).toEqual(
      DEFAULT_BACKGROUND,
    );
  });

  it('turns warm toward the cream and tinted to the colour’s hue', () => {
    const warm = hexToOklch(backgroundsFromSurfaces('warm', '#5e6ad2').light);
    const indigo = hexToOklch('#5e6ad2').h;
    // A third of the way from indigo (about 277) on round to the cream (70).
    expect(warm.h).toBeGreaterThan(indigo);
    expect(warm.h).toBeLessThan(360);
    // A grey colour has no hue: warm is the cream itself.
    const grey = hexToOklch(backgroundsFromSurfaces('warm', '#808080').light);
    // (Rounded to hex, so a faint hue lands within a few degrees.)
    expect(Math.abs(grey.h - 70)).toBeLessThan(15);
    const tinted = hexToOklch(
      backgroundsFromSurfaces('tinted', '#2e9e5b').dark,
    );
    expect(Math.abs(tinted.h - hexToOklch('#2e9e5b').h)).toBeLessThan(15);
  });

  it.each([
    ['warm', '#5e6ad2'],
    ['warm', '#0f5257'],
    ['tinted', '#2e9e5b'],
    ['tinted', '#c2549d'],
  ] as const)('%s with %s looks as it did', (surfaces, seed) => {
    for (const mode of MODES) {
      const backgrounds = backgroundsFromSurfaces(surfaces, seed);
      const ramp = backgroundRamp(mode, backgrounds[mode]);
      for (const name of ['desk', 'side', 'area', 'line', 'text', 'muted']) {
        expect(
          channelGap(ramp[name], before(mode, surfaces, seed, name)),
          `${mode} --${name}`,
        ).toBeLessThanOrEqual(2);
      }
    }
  });

  it('reads a stored `surfaces` as backgrounds, until they’re saved', () => {
    const warm = backgroundsFromSurfaces('warm', '#0f5257');
    expect(
      normalizePreferences({ surfaces: 'warm', seed: '#0f5257' }),
    ).toMatchObject({ darkBackground: warm.dark, lightBackground: warm.light });
    expect(
      normalizePreferences({
        surfaces: 'warm',
        seed: '#0f5257',
        darkBackground: '#000000',
      }),
    ).toMatchObject({ darkBackground: '#000000', lightBackground: warm.light });
    expect(normalizePreferences({})).toMatchObject({
      darkBackground: DEFAULT_BACKGROUND.dark,
      lightBackground: DEFAULT_BACKGROUND.light,
    });
    expect(normalizePreferences({ darkBackground: 'black' })).toMatchObject({
      darkBackground: DEFAULT_BACKGROUND.dark,
    });
    expect('surfaces' in normalizePreferences({ surfaces: 'warm' })).toBe(
      false,
    );
  });

  it('takes a colour typed with or without #, in any case', () => {
    expect(parseHex('#0B1120')).toBe('#0b1120');
    expect(parseHex(' 0b1120 ')).toBe('#0b1120');
    expect(parseHex('#fff')).toBeNull();
    expect(parseHex('ink')).toBeNull();
  });
});

describe('picking a background', () => {
  it('shows its mode, keeping Match system while the system shows it', () => {
    expect(themeForBackground('dark', 'light', 'dark')).toBe('light');
    expect(themeForBackground('light', 'light', 'dark')).toBe('light');
    expect(themeForBackground('system', 'light', 'light')).toBe('system');
    expect(themeForBackground('system', 'dark', 'light')).toBe('dark');
  });
});

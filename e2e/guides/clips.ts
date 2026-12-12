// The Guide's clips (docs/plans/docs-tutorials.md): short, looping
// videos of the real app, made by the same kind of script as the shots
// (./shots.ts) and on the same demo, clock and window. A script wraps the
// steps worth seeing in `clip.record('timesheet/generate', …)`; what the
// window draws meanwhile is caught frame by frame (Chromium's screencast)
// and made into website/static/clips/<name>.mp4 with ffmpeg, with a still of
// its last frame as <name>.jpg for the page to show before it plays.
//
// A video doesn't show the hand, so the script draws it: a pointer that
// glides to what it clicks, and a key hint (⌘K, ⌥⇧A) as keys are pressed.
// Each caption is also spoken: a voice reads it (Siri Voice 2 by default,
// RELAY_GUIDE_VOICE to choose another speech-framework voice, `off` for
// none) and the clip holds the caption until the line is said. The video
// carries the voice; the website plays it muted until the reader asks.
// A ring (spotlight) is the one thing to look at; a flash is a lighter,
// amber outline that briefly marks what a caption names beside it (the
// column a card moves to, the version in a panel), without moving the ring.
// Both are put in the page by the script, never by the app. The app animates
// as it does for a person (motion 'full'), steps are paced like a person's,
// and clips are in the system's theme (light or dark, System Settings ›
// Appearance), as a person's app would be: nothing here sets one.

import type { CDPSession, Locator, Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test as shots } from './shots';

const CLIPS = path.resolve('website/static/clips');

/** The clip's frame rate: smooth for a pointer, small for a page. */
const FPS = 30;

/**
 * Still time before the first step and after the last: a moment to take in
 * the screen before anything moves, and to read the end before it loops.
 */
const LEAD_MS = 1500;
const TAIL_MS = 2000;

/** A person's pace: before a click, between keys, after a step. */
const PACE = { hover: 250, key: 70, beat: 700 };

/** The voice captions are read in: a speech-framework identifier, or `off`. */
const VOICE =
  process.env.RELAY_GUIDE_VOICE ??
  'com.apple.ttsbundle.gryphon-neural_Simone_en-US_premium';

/** Spoken lines, kept by voice and text so a run re-records only what changed. */
const VOICE_CACHE = path.resolve('node_modules/.cache/relay-guide-voice');

/** A caption spoken: its audio, how long it lasts, and when it began. */
interface Line {
  file: string;
  seconds: number;
  /** Seconds since the epoch, as frames are stamped. */
  at: number;
}

let voiceBroken = false;

/** Keys as they're said: ⌘ is "Command", ↵ "Return". */
const SAID: Record<string, string> = {
  '⌘': 'Command',
  '⌥': 'Option',
  '⇧': 'Shift',
  '⌃': 'Control',
  '↵': 'Return',
  '⏎': 'Return',
  '⌫': 'Delete',
  '⌦': 'Forward Delete',
  '⇥': 'Tab',
  '⎋': 'Escape',
  '↑': 'Up arrow',
  '↓': 'Down arrow',
  '←': 'Left arrow',
  '→': 'Right arrow',
  '=': 'equals',
  '-': 'minus',
  '−': 'minus',
  ',': 'comma',
  '.': 'period',
  '/': 'slash',
  '\\': 'backslash',
  '[': 'left bracket',
  ']': 'right bracket',
};
const MODIFIERS = '⌘⌥⇧⌃';

/**
 * A caption as the voice should read it: a shortcut on screen (⇧⌥⌘L, ⌘Z,
 * ⌥⌘=) said as keys ("Shift Option Command L"), and a lone key symbol (↵,
 * ⇧→) by its name. The caption itself keeps the symbols.
 */
export function spokenCaption(text: string): string {
  return text
    .replace(
      /[⌘⌥⇧⌃]+(?:F\d{1,2}|Space|[A-Z0-9]|[↵⏎⌫⌦⇥⎋↑↓←→=,./\\[\]−]|-(?![a-z]))?/g,
      (keys) => {
        const mods = [...keys].filter((key) => MODIFIERS.includes(key));
        const rest = keys.slice(mods.length);
        // ⌘-click: the hyphen stays, said as "Command-click".
        return [...mods.map((key) => SAID[key]), rest && (SAID[rest] ?? rest)]
          .filter(Boolean)
          .join(' ');
      },
    )
    .replace(/[↵⏎⌫⌦⇥⎋↑↓←→]/g, (key) => SAID[key]);
}

/**
 * The caption said in VOICE, as an audio file and its length; null with no
 * voice (off, not on a Mac, or the voice isn't downloaded: then it warns once
 * and the clips stay silent).
 */
function speak(text: string): Omit<Line, 'at'> | null {
  if (VOICE === 'off' || voiceBroken) return null;
  try {
    mkdirSync(VOICE_CACHE, { recursive: true });
    const said = spokenCaption(text);
    const hash = createHash('sha1').update(`${VOICE}\n${said}`).digest('hex');
    const file = path.join(VOICE_CACHE, `${hash}.caf`);
    // Run by `swift` itself: a compiled copy isn't offered Siri's voices.
    if (!existsSync(file))
      execFileSync('swift', [
        path.resolve('scripts/speak.swift'),
        VOICE,
        file,
        said,
      ]);
    const seconds = Number(
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'csv=p=0',
        file,
      ])
        .toString()
        .trim(),
    );
    return { file, seconds };
  } catch (error) {
    voiceBroken = true;
    console.warn(
      `Clips stay silent: no voice ${VOICE} (${(error as Error).message.split('\n')[0]}). Download it in System Settings › Accessibility › Read & Speak, or set RELAY_GUIDE_VOICE=off.`,
    );
    return null;
  }
}

interface Frame {
  data: string;
  /** Seconds, as the screencast stamps them. */
  at: number;
}

export interface Clip {
  /** Records what `steps` do as website/static/clips/<name>.mp4. */
  record: (name: string, steps: () => Promise<void>) => Promise<void>;
  /** Glides the pointer to `target` and clicks it. */
  click: (
    target: Locator,
    options?: Parameters<Locator['click']>[0],
  ) => Promise<void>;
  /**
   * Drags `source` as a hand does: presses at its centre (or `from`, an
   * offset in its box), glides to `to` (another element's centre, or `to`'s
   * `x`/`y` offset in it) or by `dx`/`dy`, and lets go.
   */
  drag: (
    source: Locator,
    to: Locator | { dx?: number; dy?: number },
    options?: {
      from?: { x: number; y: number };
      at?: { x: number; y: number };
    },
  ) => Promise<void>;
  /** Glides the pointer over `target` (a hover shows its tooltip). */
  point: (target: Locator) => Promise<void>;
  /** Presses keys (`Mod+Alt+G`), shown in the key hint. */
  keys: (keys: string) => Promise<void>;
  /** Types as a person does, a key at a time. */
  type: (text: string) => Promise<void>;
  /** A moment to read what a step showed. */
  beat: (ms?: number) => Promise<void>;
  /**
   * A line of text over the video's foot saying what's happening ("Accept
   * all drafts at once"), until the next caption or `null`. `flash` marks
   * what the line names as it's said (see `flash`).
   */
  caption: (
    text: string | null,
    options?: { flash?: Flashed; label?: string },
  ) => Promise<void>;
  /** A ring around `target` (scrolled into view), the rest dimmed, until `null`. */
  spotlight: (target: Locator | null) => Promise<void>;
  /**
   * The secondary highlight: an amber outline that pulses on each target
   * for a moment and fades, leaving the ring where it is. For what a caption
   * refers to beside the main thing: where a card will go, where a value
   * came from, a column, a menu. `label` tags it ("Next release"); `hold`
   * keeps it until `flash(null)`. Targets off screen are left out, never
   * scrolled to (that would move the ring's subject); a row out of view in
   * an open menu's list is scrolled into it, as that moves only the menu.
   */
  flash: (
    targets: Flashed | null,
    options?: { label?: string; hold?: boolean },
  ) => Promise<void>;
}

/** What a flash marks: one element or several. */
export type Flashed = Locator | Locator[];

/** The pointer and the key hint, drawn over the page (never by the app). */
function hand() {
  const id = 'guide-hand';
  if (document.getElementById(id)) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    #${id}, #${id}-keys { position: fixed; z-index: 2147483647; pointer-events: none; }
    #${id} { left: 0; top: 0; width: 22px; height: 22px; transform: translate(-100px, -100px); }
    #${id} svg { width: 22px; height: 22px; filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.35)); }
    #${id}::after { content: ''; position: absolute; left: -14px; top: -14px; width: 28px; height: 28px;
      border-radius: 50%; background: rgb(80 120 255 / 0.35); transform: scale(0); opacity: 0; }
    #${id}.down::after { animation: guide-press 450ms ease-out; }
    @keyframes guide-press { 0% { transform: scale(0.3); opacity: 1 } 100% { transform: scale(1.6); opacity: 0 } }
    #${id}-caption, #${id}-ring { position: fixed; z-index: 2147483646; pointer-events: none; }
    #${id}-caption { left: 50%; bottom: 86px; transform: translateX(-50%) translateY(6px); max-width: 72%;
      padding: 10px 18px; border-radius: 12px; color: #fff; background: rgb(22 22 28 / 0.9);
      font: 600 17px/1.35 -apple-system, system-ui, sans-serif; text-align: center;
      box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14), 0 6px 20px rgb(0 0 0 / 0.3); opacity: 0; transition: opacity 220ms, transform 220ms; }
    #${id}-caption.on { opacity: 1; transform: translateX(-50%); }
    #${id}-caption.top { bottom: auto; top: 56px; }
    #${id}-ring { border: 3px solid rgb(80 120 255); border-radius: 10px; opacity: 0;
      box-shadow: 0 0 0 9999px rgb(0 0 0 / 0.28); transition: opacity 250ms, left 250ms, top 250ms, width 250ms, height 250ms; }
    #${id}-ring.on { opacity: 1; }
    #${id}-flash { position: fixed; z-index: 2147483646; pointer-events: none; border-radius: 9px;
      border: 2px solid rgb(255 186 60); background: rgb(255 186 60 / 0.1);
      box-shadow: 0 0 0 4px rgb(255 186 60 / 0.25); animation: guide-flash 1800ms ease-in-out forwards; }
    #${id}-flash.hold { animation-name: guide-flash-hold; }
    #${id}-flash span { position: absolute; left: -2px; bottom: calc(100% + 6px); white-space: nowrap;
      padding: 3px 8px; border-radius: 6px; color: #1a1205; background: rgb(255 186 60);
      font: 600 13px/1.3 -apple-system, system-ui, sans-serif; }
    @keyframes guide-flash { 0% { opacity: 0; transform: scale(1.06) } 15% { opacity: 1; transform: scale(1) }
      40% { opacity: 0.45 } 60% { opacity: 1 } 80% { opacity: 1 } 100% { opacity: 0 } }
    @keyframes guide-flash-hold { 0% { opacity: 0; transform: scale(1.06) } 15% { opacity: 1; transform: scale(1) }
      40% { opacity: 0.45 } 60%, 100% { opacity: 1 } }
    #${id}-keys { left: 50%; bottom: 28px; transform: translateX(-50%); display: flex; gap: 6px;
      opacity: 0; transition: opacity 180ms; font: 600 18px/1 -apple-system, system-ui, sans-serif; }
    #${id}-keys.on { opacity: 1; }
    #${id}-keys kbd { min-width: 34px; padding: 9px 11px; border-radius: 9px; text-align: center; color: #fff;
      background: rgb(28 28 32 / 0.88); box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14), 0 4px 14px rgb(0 0 0 / 0.3); font: inherit; }
  `);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  const pointer = document.createElement('div');
  pointer.id = id;
  pointer.innerHTML =
    '<svg viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13 19.4 L10.1 13 L16 13 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const keys = document.createElement('div');
  keys.id = `${id}-keys`;
  const caption = document.createElement('div');
  caption.id = `${id}-caption`;
  const ring = document.createElement('div');
  ring.id = `${id}-ring`;
  document.body.append(ring, caption, pointer, keys);

  window.addEventListener(
    'mousemove',
    (event) => {
      pointer.style.transform = `translate(${event.clientX - 3}px, ${event.clientY - 2}px)`;
    },
    true,
  );
  window.addEventListener(
    'mousedown',
    () => {
      pointer.classList.remove('down');
      void pointer.offsetWidth;
      pointer.classList.add('down');
    },
    true,
  );

  // The caption moves out of the way, as subtitles do: from the foot of
  // the window to the top while it would cover what the clip shows (the
  // ring, a flash, an open menu, popover or dialog), and back once the
  // foot is clear. Looked at a few times a second, so a menu opened under
  // a caption already showing moves it too.
  const SHOWN =
    '#guide-hand-ring.on, #guide-hand-flash, [popover]:popover-open, [role="dialog"], [role="menu"], [role="listbox"], [role="tooltip"], [data-testid="toast-message"]';
  const FOOT = 86;
  const HEAD = 56;
  // Floating: it, or a box it's in, is laid over the page (fixed, absolute,
  // a popover or dialog in the top layer).
  const floats = (element: Element) => {
    for (
      let at: Element | null = element;
      at && at !== document.body;
      at = at.parentElement
    ) {
      if (at.matches(':popover-open, dialog[open]')) return true;
      const { position } = getComputedStyle(at);
      if (position === 'fixed' || position === 'absolute') return true;
    }
    return false;
  };
  const covered = (top: number, height: number) => {
    const left = caption.offsetLeft - caption.offsetWidth / 2;
    const right = left + caption.offsetWidth;
    let area = 0;
    for (const element of document.querySelectorAll(SHOWN)) {
      // Only what floats over the page: a list drawn in it (the Timesheet's
      // calendar is a listbox) is the page itself.
      if (!floats(element)) continue;
      const box = element.getBoundingClientRect();
      const w = Math.min(right, box.right) - Math.max(left, box.left);
      const h = Math.min(top + height, box.bottom) - Math.max(top, box.top);
      if (w > 0 && h > 0) area += w * h;
    }
    return area;
  };
  setInterval(() => {
    if (!caption.classList.contains('on')) return;
    const height = caption.offsetHeight;
    const foot = window.innerHeight - FOOT - height;
    const atTop = caption.classList.contains('top');
    const here = covered(atTop ? HEAD : foot, height);
    if (here === 0) {
      // At the top only while needed: back down once the foot is clear.
      if (atTop && covered(foot, height) === 0) caption.classList.remove('top');
      return;
    }
    if (covered(atTop ? foot : HEAD, height) < here)
      caption.classList.toggle('top', !atTop);
  }, 120);

  const NAMES: Record<string, string> = {
    Enter: '↵',
    Escape: 'esc',
    Backspace: '⌫',
    Delete: '⌦',
    Tab: '⇥',
    Space: 'Space',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    BracketLeft: '[',
    BracketRight: ']',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    Equal: '=',
    Minus: '-',
  };
  const MODIFIERS = ['Control', 'Alt', 'Shift', 'Meta'];
  let hide = 0;
  window.addEventListener(
    'keydown',
    (event) => {
      if (MODIFIERS.includes(event.key)) return;
      const held = event.metaKey || event.ctrlKey || event.altKey;
      const name =
        NAMES[event.code] ??
        event.code.replace(/^Key|^Digit/, '').replace(/^F(\d+)$/, 'F$1');
      const typing =
        !held &&
        !NAMES[event.code] &&
        (event.target as HTMLElement | null)?.closest?.(
          'input, textarea, [contenteditable]',
        );
      // Words being typed show as words, not as keys.
      if (typing) return;
      const parts = [
        event.ctrlKey && '⌃',
        event.altKey && '⌥',
        event.shiftKey && '⇧',
        event.metaKey && '⌘',
        name,
      ].filter(Boolean) as string[];
      keys.replaceChildren(
        ...parts.map((part) => {
          const kbd = document.createElement('kbd');
          kbd.textContent = part;
          return kbd;
        }),
      );
      keys.classList.add('on');
      window.clearTimeout(hide);
      hide = window.setTimeout(() => keys.classList.remove('on'), 1100);
    },
    true,
  );
}

/**
 * Frames as an MP4 at FPS, each held until the next, with the spoken lines
 * laid where their captions showed, and its last frame as a still.
 */
function encode(name: string, frames: Frame[], end: number, lines: Line[]) {
  const work = mkdtempSync(path.join(tmpdir(), 'relay-clip-'));
  try {
    const list: string[] = [];
    frames.forEach((frame, index) => {
      const file = path.join(work, `${String(index).padStart(5, '0')}.jpg`);
      writeFileSync(file, Buffer.from(frame.data, 'base64'));
      const until = frames[index + 1]?.at ?? end;
      list.push(
        `file '${file}'`,
        `duration ${Math.max(until - frame.at, 0.001).toFixed(4)}`,
      );
    });
    // The concat demuxer can't be trusted with the last image's duration
    // (dropped, or doubled when it's listed again): the filter below holds
    // the last frame instead and trims the clip to its length.
    const listFile = path.join(work, 'frames.txt');
    writeFileSync(listFile, list.join('\n'));

    mkdirSync(path.dirname(path.join(CLIPS, name)), { recursive: true });
    const start = frames[0].at;
    const voices = lines.map((line, index) => {
      const ms = Math.max(0, Math.round((line.at - start) * 1000));
      return `[${index + 1}:a]adelay=${ms}:all=1[l${index}]`;
    });
    const sound =
      lines.length === 0
        ? []
        : [
            ...voices,
            `${lines.map((_, index) => `[l${index}]`).join('')}amix=inputs=${lines.length}:normalize=0,apad[a]`,
          ];
    const mp4 = path.join(CLIPS, `${name}.mp4`);
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listFile,
      ...lines.flatMap((line) => ['-i', line.file]),
      '-filter_complex',
      [
        `[0:v]tpad=stop_mode=clone:stop_duration=${Math.ceil(end - frames.at(-1)!.at) + 1},fps=${FPS},trim=duration=${(end - start).toFixed(3)},setpts=PTS-STARTPTS,scale=trunc(iw/2)*2:trunc(ih/2)*2[v]`,
        ...sound,
      ].join(';'),
      '-map',
      '[v]',
      ...(lines.length === 0
        ? ['-an']
        : ['-map', '[a]', '-c:a', 'aac', '-b:a', '96k', '-shortest']),
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '24',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      mp4,
    ]);
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      path.join(work, `${String(frames.length - 1).padStart(5, '0')}.jpg`),
      '-q:v',
      '3',
      path.join(CLIPS, `${name}.jpg`),
    ]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Draws the amber flash on each target in view (or clears every held one
 * with null). It doesn't wait: the caption it goes with is what's paced.
 */
async function flashOn(
  page: Page,
  targets: Flashed | null,
  options: { label?: string; hold?: boolean } = {},
) {
  const list = targets ? [targets].flat() : [];
  const marks = (
    await Promise.all(
      list.map(async (target) => {
        // In a menu, popover or palette (the window's top layer, above any
        // z-index), the flash goes in that layer, else the menu hides it.
        const layer = await target
          .evaluateHandle(
            (element) => element.closest(':popover-open'),
            undefined,
            { timeout: 500 },
          )
          .catch(() => null);
        // A row scrolled out of a long menu's list is brought into its view:
        // that scrolls only the menu, never the page under the ring.
        if (layer && (await layer.evaluate((found) => found !== null)))
          await target
            .evaluate(
              (element) => element.scrollIntoView({ block: 'nearest' }),
              undefined,
              { timeout: 500 },
            )
            .catch(() => undefined);
        // A flash is a hint, never a step: what isn't there is left out.
        const box = await target
          .boundingBox({ timeout: 500 })
          .catch(() => null);
        if (!box) return null;
        return { box, layer };
      }),
    )
  ).filter((mark) => mark !== null);
  await page.evaluate(
    ({ marks, label, hold, clear }) => {
      if (clear)
        for (const old of document.querySelectorAll('#guide-hand-flash.hold'))
          old.remove();
      marks.forEach(({ box, layer }, index) => {
        const pad = 4;
        const flash = document.createElement('div');
        flash.id = 'guide-hand-flash';
        if (hold) flash.classList.add('hold');
        Object.assign(flash.style, {
          left: `${box.x - pad}px`,
          top: `${box.y - pad}px`,
          width: `${box.width + pad * 2}px`,
          height: `${box.height + pad * 2}px`,
        });
        if (label && index === 0) {
          const tag = document.createElement('span');
          tag.textContent = label;
          flash.append(tag);
        }
        (layer instanceof Element ? layer : document.body).append(flash);
        if (!hold) window.setTimeout(() => flash.remove(), 1900);
      });
    },
    { marks, label: options.label, hold: options.hold, clear: !targets },
  );
}

/** Where the pointer is, so the next glide starts from there. */
const at = new WeakMap<Page, { x: number; y: number }>();

async function glide(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('Nothing to point at: the target has no box.');
  const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const from = at.get(page) ?? { x: 640, y: 420 };
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(8, Math.min(30, Math.round(distance / 18)));
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    // Ease in and out, as a hand moves.
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    await page.mouse.move(
      from.x + (to.x - from.x) * eased,
      from.y + (to.y - from.y) * eased,
    );
    await wait(14);
  }
  at.set(page, to);
}

export const test = shots.extend<{ clip: Clip }>({
  motion: 'full',
  clip: async ({ page }, use) => {
    let session: CDPSession | undefined;
    /** The spoken lines of the clip being recorded; null between clips. */
    let lines: Line[] | null = null;
    const handOn = () => page.evaluate(hand);
    await handOn();
    // A reload (or a page of its own) drops the hand: draw it again.
    page.on('load', () => void handOn().catch(() => undefined));

    const press = async (keys: string) => {
      const mac =
        (await page.evaluate(
          () => document.documentElement.dataset.platform,
        )) === 'macos';
      await page.keyboard.press(keys.replace('Mod', mac ? 'Meta' : 'Control'));
    };

    await use({
      async record(name, steps) {
        const frames: Frame[] = [];
        lines = [];
        session = await page.context().newCDPSession(page);
        session.on('Page.screencastFrame', (frame) => {
          frames.push({
            data: frame.data,
            // Our clock, as captions are stamped, so each spoken line
            // plays when its caption shows (the screencast's own clock can
            // be a second off).
            at: Date.now() / 1000,
          });
          void session
            ?.send('Page.screencastFrameAck', { sessionId: frame.sessionId })
            .catch(() => undefined);
        });
        await session.send('Page.startScreencast', {
          format: 'jpeg',
          quality: 92,
          everyNthFrame: 1,
        });
        // A key hint, caption or ring left from the steps before isn't this clip's.
        await page.evaluate(() => {
          for (const id of ['keys', 'caption', 'ring'])
            document.getElementById(`guide-hand-${id}`)?.classList.remove('on');
          for (const old of document.querySelectorAll('#guide-hand-flash'))
            old.remove();
        });
        // A nudge so the first frame comes now, not at the next change.
        await page.mouse.move(at.get(page)?.x ?? 640, at.get(page)?.y ?? 420);
        await wait(LEAD_MS);
        await steps();
        await wait(TAIL_MS);
        const spoken = lines;
        lines = null;
        const end = Date.now() / 1000;
        await session.send('Page.stopScreencast');
        await session.detach();
        session = undefined;
        if (frames.length === 0)
          throw new Error(`The clip ${name} caught no frames.`);
        // The end held at least TAIL_MS past the last change.
        const last = frames.at(-1) as Frame;
        encode(name, frames, Math.max(end, last.at + TAIL_MS / 1000), spoken);
      },
      async click(target, options) {
        await glide(page, target);
        await wait(PACE.hover);
        await target.click(options);
        await wait(PACE.beat);
      },
      async drag(source, to, options) {
        await glide(page, source);
        const box = await source.boundingBox();
        if (!box) throw new Error('Nothing to drag: it isn’t shown.');
        const from = {
          x: box.x + (options?.from?.x ?? box.width / 2),
          y: box.y + (options?.from?.y ?? box.height / 2),
        };
        let end: { x: number; y: number };
        if ('dx' in to || 'dy' in to) {
          const by = to as { dx?: number; dy?: number };
          end = { x: from.x + (by.dx ?? 0), y: from.y + (by.dy ?? 0) };
        } else {
          const target = await (to as Locator).boundingBox();
          if (!target) throw new Error('Nowhere to drop: it isn’t shown.');
          end = {
            x: target.x + (options?.at?.x ?? target.width / 2),
            y: target.y + (options?.at?.y ?? target.height / 2),
          };
        }
        await page.mouse.move(from.x, from.y);
        await wait(PACE.hover);
        await page.mouse.down();
        const steps = 24;
        for (let step = 1; step <= steps; step++) {
          const t = step / steps;
          const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
          await page.mouse.move(
            from.x + (end.x - from.x) * eased,
            from.y + (end.y - from.y) * eased,
          );
          await wait(20);
        }
        await page.mouse.up();
        at.set(page, end);
        await wait(PACE.beat);
      },
      async point(target) {
        await glide(page, target);
        await wait(PACE.beat);
      },
      async keys(keys) {
        await press(keys);
        await wait(PACE.beat);
      },
      async type(text) {
        await page.keyboard.type(text, { delay: PACE.key });
        await wait(PACE.hover);
      },
      beat: (ms = PACE.beat) => wait(ms),
      async caption(text, options) {
        // Said before it shows, so the voice starts with the caption.
        const line = text && lines ? speak(text) : null;
        await page.evaluate((text) => {
          const caption = document.getElementById('guide-hand-caption');
          if (!caption) return;
          if (text) caption.textContent = text;
          caption.classList.toggle('on', Boolean(text));
        }, text);
        if (line) lines?.push({ ...line, at: Date.now() / 1000 });
        if (text && options?.flash)
          await flashOn(page, options.flash, { label: options.label });
        // Long enough to read, and to hear, before the hand moves on.
        if (text)
          await wait(
            Math.max(
              900,
              text.length * 45,
              line ? line.seconds * 1000 + 300 : 0,
            ),
          );
      },
      async spotlight(target) {
        // A ring off screen rings nothing: bring its target into view first.
        await target?.scrollIntoViewIfNeeded();
        const box = target ? await target.boundingBox() : null;
        // In a menu, popover or palette (the window's top layer, above any
        // z-index), the ring goes in that layer, else the popover hides it.
        const layer = target
          ? await target
              .evaluateHandle((element) => element.closest(':popover-open'))
              .catch(() => null)
          : null;
        await page.evaluate(
          ({ box, layer }) => {
            // A popover that closed took the ring with it: a new one, at rest.
            let ring = document.getElementById('guide-hand-ring');
            if (!ring) {
              ring = document.createElement('div');
              ring.id = 'guide-hand-ring';
            }
            const home = layer instanceof Element ? layer : document.body;
            if (ring.parentElement !== home) home.append(ring);
            if (box) {
              const pad = 6;
              Object.assign(ring.style, {
                left: `${box.x - pad}px`,
                top: `${box.y - pad}px`,
                width: `${box.width + pad * 2}px`,
                height: `${box.height + pad * 2}px`,
              });
            }
            ring.classList.toggle('on', Boolean(box));
          },
          { box, layer },
        );
        if (box) await wait(PACE.beat);
      },
      async flash(targets, options) {
        await flashOn(page, targets, options);
        if (targets && !options?.hold) await wait(PACE.beat);
      },
    });
    await session?.detach().catch(() => undefined);
  },
});

export { expect };

// Screenshots through Chrome's debugging protocol (docs/plans/browser-bridge.md
// › Captures): it needs only the site's permission (captureVisibleTab wants
// every site's). Chrome shows its "started debugging" bar while attached.
//
// A whole page is taken as a person would see it: a screen at a time,
// scrolled, then stitched. Asking Chrome to paint past the viewport (DevTools'
// "Capture full size screenshot") repeats the first screen down the picture on
// some pages, and never loads what loads as it's scrolled to.

import type { ShotFormat } from '../../src/shared/browser';
import { elementBox } from './webmcp';

/** A part of the page, in document pixels. */
export type Clip = { x: number; y: number; width: number; height: number };

/** How a picture is encoded: PNG (lossless), or JPEG / WebP at a quality. */
export interface Encoding {
  format: ShotFormat;
  /** 0–100, for JPEG and WebP. */
  quality: number;
}

/** The tallest whole page taken, in CSS pixels; past it, its top (`cut`). */
const MAX_PAGE_HEIGHT = 16_000;
/** How long a screen settles after a scroll (lazy images, animations). */
const SETTLE_MS = 350;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

type Target = chrome.debugger.Debuggee;

/** Runs `expression` in the page; its value. */
async function evaluate<T>(target: Target, expression: string): Promise<T> {
  const { result, exceptionDetails } = (await chrome.debugger.sendCommand(
    target,
    'Runtime.evaluate',
    { expression, returnByValue: true, awaitPromise: true },
  )) as { result: { value: T }; exceptionDetails?: { text: string } };
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
}

/** A picture, base64: what the tab shows, or `clip` (document pixels). */
async function shot(target: Target, encoding: Encoding, clip?: Clip) {
  const { data } = (await chrome.debugger.sendCommand(
    target,
    'Page.captureScreenshot',
    {
      format: encoding.format,
      ...(encoding.format === 'png' ? {} : { quality: encoding.quality }),
      fromSurface: true,
      ...(clip
        ? { clip: { ...clip, scale: 1 }, captureBeyondViewport: true }
        : {}),
    },
  )) as { data: string };
  return data;
}

const scrollWindowTo = (target: Target, y: number) =>
  evaluate<number>(
    target,
    `window.scrollTo({ top: ${Math.round(y)}, left: 0, behavior: 'instant' }), window.scrollY`,
  );

/**
 * What scrolls the page, and where it is now: the window, or (an app that
 * scrolls inside a box of its own) the largest box that scrolls, marked
 * `data-relay-scroller`. `top` and `bottom` are where its visible part is on
 * the screen; `view` the screen's height. Measured again for every screen:
 * Chrome's "started debugging" bar shrinks the screen just after attaching.
 */
interface Scroll {
  kind: 'window' | 'box' | 'none';
  width: number;
  view: number;
  ratio: number;
  /** How far it scrolls. */
  range: number;
  top: number;
  bottom: number;
  /** Where it's scrolled now. */
  at: number;
}

const MEASURE = `(() => {
  const base = { width: innerWidth, view: innerHeight, ratio: devicePixelRatio };
  const doc = document.scrollingElement || document.documentElement;
  let box = document.querySelector('[data-relay-scroller]');
  if (!box && doc.scrollHeight > innerHeight + 1)
    return { ...base, kind: 'window', range: doc.scrollHeight - innerHeight,
      top: 0, bottom: innerHeight, at: scrollY };
  if (!box) {
    let area = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (el.scrollHeight <= el.clientHeight + 1) continue;
      const overflow = getComputedStyle(el).overflowY;
      if (overflow !== 'auto' && overflow !== 'scroll' && overflow !== 'overlay') continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height > area) { area = r.width * r.height; box = el; }
    }
    if (!box) return { ...base, kind: 'none', range: 0, top: 0, bottom: innerHeight, at: 0 };
    box.setAttribute('data-relay-scroller', '');
  }
  const r = box.getBoundingClientRect();
  return { ...base, kind: 'box', range: box.scrollHeight - box.clientHeight,
    top: Math.max(0, r.top), bottom: Math.min(innerHeight, r.bottom), at: box.scrollTop };
})()`;

const scrollBoxTo = (target: Target, y: number) =>
  evaluate<number>(
    target,
    `(() => { const el = document.querySelector('[data-relay-scroller]');
      el.scrollTop = ${Math.round(y)}; return el.scrollTop; })()`,
  );

/**
 * While a page is taken: no transitions or animations (a section that
 * slides in as it's reached is in place at once), no smooth scrolling.
 */
const FREEZE = `(() => {
  const style = document.createElement('style');
  style.id = 'relay-capture';
  style.textContent = '*, *::before, *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; scroll-behavior: auto !important; }';
  document.documentElement.append(style);
})()`;

/** Hides what stays put while `root` scrolls (a header), to show it once. */
const hideFixed = (root: string) => `(() => {
  for (const el of document.querySelectorAll('${root} *')) {
    const position = getComputedStyle(el).position;
    if (position !== 'fixed' && position !== 'sticky') continue;
    el.setAttribute('data-relay-visibility', el.style.visibility);
    el.style.setProperty('visibility', 'hidden', 'important');
  }
})()`;

/** Everything the capture changed, put back. */
const RESTORE = `(() => {
  for (const el of document.querySelectorAll('[data-relay-visibility]')) {
    el.style.visibility = el.getAttribute('data-relay-visibility');
    el.removeAttribute('data-relay-visibility');
  }
  document.querySelector('[data-relay-scroller]')?.removeAttribute('data-relay-scroller');
  document.getElementById('relay-capture')?.remove();
})()`;

async function toBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** A screen, taken lossless: it's encoded once, when stitched. */
const LOSSLESS: Encoding = { format: 'png', quality: 100 };

const bitmapOf = async (base64: string) =>
  createImageBitmap(
    await (await fetch(`data:image/png;base64,${base64}`)).blob(),
  );

/** How long Chrome's "started debugging" bar takes to appear and resize. */
const BAR_MS = 500;
/** A pause per screen on the first pass down, for what loads as it's reached. */
const PASS_MS = 150;

/**
 * The whole page, a screen at a time, stitched at one pixel per CSS pixel
 * (a full page at the screen's 2× is a very large file). First a pass down
 * the page and back, so images that load as they're reached have loaded and
 * the page has its final length; then the first screen whole and, scrolled
 * a screen further each time, the scrolling part of each, measured as it's
 * taken; what's under a scrolling box (a footer) from the last. Up to
 * MAX_PAGE_HEIGHT tall (`cut` past it). Scrollbars, animations and the
 * scroll are put back after.
 */
async function wholePage(target: Target, encoding: Encoding) {
  await sleep(BAR_MS);
  const first = await evaluate<Scroll>(target, MEASURE);
  if (first.kind === 'none' || first.range < 1)
    return { data: await shot(target, encoding), cut: false };

  const scroll = (y: number) =>
    first.kind === 'window'
      ? scrollWindowTo(target, y)
      : scrollBoxTo(target, y);
  const measure = () => evaluate<Scroll>(target, MEASURE);
  const frames: (Scroll & { bitmap: ImageBitmap })[] = [];
  let cut = false;
  await chrome.debugger
    .sendCommand(target, 'Emulation.setScrollbarsHidden', { hidden: true })
    .catch(() => undefined);
  try {
    await evaluate(target, FREEZE);
    // Down the page once: what loads as it's reached loads now.
    for (let y = 0; y < first.range; y += first.bottom - first.top) {
      await scroll(y);
      await sleep(PASS_MS);
    }
    await scroll(first.range);
    await sleep(SETTLE_MS);

    for (let y = 0; ;) {
      const now = await measure();
      const limit = Math.max(0, MAX_PAGE_HEIGHT - now.view);
      cut = now.range > limit;
      await scroll(Math.min(y, now.range, limit));
      await sleep(SETTLE_MS);
      const frame = await measure();
      frames.push({
        ...frame,
        bitmap: await bitmapOf(await shot(target, LOSSLESS)),
      });
      // After the first screen, what stays put would repeat.
      if (frames.length === 1)
        await evaluate(
          target,
          hideFixed(first.kind === 'window' ? 'body' : '[data-relay-scroller]'),
        );
      const previous = frames[frames.length - 2];
      if (
        frame.at >= Math.min(frame.range, limit) ||
        (previous && frame.at <= previous.at)
      )
        break;
      y = frame.at + (frame.bottom - frame.top);
    }
  } finally {
    await evaluate(target, RESTORE).catch(() => undefined);
    await chrome.debugger
      .sendCommand(target, 'Emulation.setScrollbarsHidden', { hidden: false })
      .catch(() => undefined);
    await scroll(first.at).catch(() => undefined);
  }

  const last = frames[frames.length - 1];
  const width = Math.round(frames[0].width);
  const canvas = new OffscreenCanvas(
    width,
    Math.round(Math.max(frames[0].view, last.at + last.view)),
  );
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Chrome couldn’t make the picture.');
  // A part of a screen (CSS pixels from its top) drawn at `y` in the page.
  const draw = (
    { bitmap, ratio }: Scroll & { bitmap: ImageBitmap },
    from: number,
    to: number,
    y: number,
  ) => {
    if (to > from)
      context.drawImage(
        bitmap,
        0,
        from * ratio,
        bitmap.width,
        (to - from) * ratio,
        0,
        y,
        width,
        to - from,
      );
  };
  frames.forEach((frame, index) =>
    index === 0
      ? draw(frame, 0, frame.view, 0)
      : draw(frame, frame.top, frame.bottom, frame.top + frame.at),
  );
  // Below a scrolling box (a footer that stays put): from the last screen.
  draw(last, last.bottom, last.view, last.bottom + last.at);
  for (const { bitmap } of frames) bitmap.close();
  const blob = await canvas.convertToBlob({
    type: `image/${encoding.format}`,
    ...(encoding.format === 'png' ? {} : { quality: encoding.quality / 100 }),
  });
  return { data: await toBase64(blob), cut };
}

/** An element to take: by CSS selector, or by words it shows. */
export interface ElementQuery {
  selector: string | null;
  text: string | null;
}

/**
 * One element: found once Chrome's "started debugging" bar has settled (it
 * moves the page), scrolled to so it's painted, clipped, scrolled back.
 */
async function element(
  target: Target,
  query: ElementQuery,
  encoding: Encoding,
) {
  await sleep(BAR_MS);
  const found = await evaluate<Awaited<ReturnType<typeof elementBox>>>(
    target,
    `(${elementBox.toString()})(${JSON.stringify(query.selector)}, ${JSON.stringify(query.text)})`,
  );
  if (!found?.ok) throw new Error(found?.error ?? 'The page didn’t answer.');
  const box: Clip = {
    x: found.x,
    y: found.y,
    width: found.width,
    height: found.height,
  };
  const was = await evaluate<number>(target, 'scrollY');
  try {
    // The clip is in document pixels, wherever the scroll stops (the page's end).
    await scrollWindowTo(target, box.y);
    await sleep(SETTLE_MS);
    return { data: await shot(target, encoding, box), cut: false };
  } finally {
    await scrollWindowTo(target, was).catch(() => undefined);
  }
}

/**
 * A tab as a data URL in `encoding`: what it shows, the whole page (`full`),
 * or one element (`element`).
 */
export async function pictureOf(
  tabId: number,
  options: { element?: ElementQuery; full: boolean; encoding: Encoding },
): Promise<{ dataUrl: string; cut?: boolean }> {
  const target = { tabId };
  const { encoding } = options;
  try {
    await chrome.debugger.attach(target, '1.3');
  } catch (error) {
    throw new Error(
      /attached/i.test(messageOf(error))
        ? 'DevTools (or another debugger) is open on this tab: close it to take a screenshot.'
        : `Chrome didn’t let Relay picture this tab: ${messageOf(error)}`,
    );
  }
  const started = performance.now();
  try {
    const { data, cut } = options.element
      ? await element(target, options.element, encoding)
      : options.full
        ? await wholePage(target, encoding)
        : { data: await shot(target, encoding), cut: false };
    // In the worker's console (chrome://extensions › service worker): where
    // a slow screenshot spent its time, and how large it came out.
    console.info(
      `[relay] ${options.element ? 'element' : options.full ? 'full page' : 'viewport'} screenshot, ${encoding.format}: ${Math.round(performance.now() - started)}ms, ${Math.round((data.length * 3) / 4 / 1024)} KB`,
    );
    return {
      dataUrl: `data:image/${encoding.format};base64,${data}`,
      ...(cut ? { cut } : {}),
    };
  } finally {
    await chrome.debugger.detach(target).catch(() => undefined);
  }
}

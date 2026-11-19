// Screenshots through Chrome's debugging protocol (docs/plans/browser-bridge.md
// › Captures): it needs only the site's permission (captureVisibleTab wants
// every site's). Chrome shows its "started debugging" bar while attached, and
// that bar resizes the page a moment after attaching: every capture waits for
// it to settle, or a whole page repeats its first screen down the picture.

import type { ShotFormat } from '../../src/shared/browser';
import { acquire, release } from './debuggee';
import { elementBox } from './webmcp';

/** A part of the page, in document pixels. */
export type Clip = { x: number; y: number; width: number; height: number };

/** How a picture is encoded: PNG (lossless), or JPEG / WebP at a quality. */
export interface Encoding {
  format: ShotFormat;
  /** 0–100, for JPEG and WebP. */
  quality: number;
}

/** How long Chrome's "started debugging" bar takes to appear and resize. */
const BAR_MS = 500;
/** How long an element settles after it's scrolled to (lazy images). */
const SETTLE_MS = 350;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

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

/**
 * A picture, base64: what the tab shows; `clip` (document pixels); or, with
 * `beyond`, the whole page past the viewport in one capture.
 */
async function shot(
  target: Target,
  encoding: Encoding,
  clip?: Clip,
  beyond = false,
) {
  const { data } = (await chrome.debugger.sendCommand(
    target,
    'Page.captureScreenshot',
    {
      format: encoding.format,
      ...(encoding.format === 'png' ? {} : { quality: encoding.quality }),
      fromSurface: true,
      ...(clip
        ? { clip: { ...clip, scale: 1 }, captureBeyondViewport: true }
        : beyond
          ? { captureBeyondViewport: true }
          : {}),
    },
  )) as { data: string };
  return data;
}

/** Where the page is scrolled, and putting it back there. */
const scrollOf = (target: Target) =>
  evaluate<{ x: number; y: number }>(target, '({ x: scrollX, y: scrollY })');
const scrollTo = (target: Target, x: number, y: number) =>
  evaluate(
    target,
    `window.scrollTo({ left: ${Math.round(x)}, top: ${Math.round(y)}, behavior: 'instant' })`,
  );

/**
 * The whole page in one capture, as DevTools' "Capture full size
 * screenshot": nothing is scrolled to take it. Chrome stretches the viewport
 * to the page's height to paint it, which leaves the page at its top: the
 * scroll is put back after.
 */
async function wholePage(target: Target, encoding: Encoding) {
  await sleep(BAR_MS);
  const was = await scrollOf(target);
  try {
    return await shot(target, encoding, undefined, true);
  } finally {
    await scrollTo(target, was.x, was.y).catch(() => undefined);
  }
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
  const was = await scrollOf(target);
  try {
    // The clip is in document pixels, wherever the scroll stops (the page's end).
    await scrollTo(target, was.x, box.y);
    await sleep(SETTLE_MS);
    return await shot(target, encoding, box);
  } finally {
    await scrollTo(target, was.x, was.y).catch(() => undefined);
  }
}

/**
 * A tab as a data URL in `encoding`: what it shows, the whole page (`full`),
 * or one element (`element`).
 */
export async function pictureOf(
  tabId: number,
  options: { element?: ElementQuery; full: boolean; encoding: Encoding },
): Promise<{ dataUrl: string }> {
  const target = { tabId };
  const { encoding } = options;
  // The tab's debugger session, shared with a recording that's running.
  await acquire(tabId);
  const started = performance.now();
  try {
    const data = options.element
      ? await element(target, options.element, encoding)
      : options.full
        ? await wholePage(target, encoding)
        : await shot(target, encoding);
    // In the worker's console (chrome://extensions › service worker): where
    // a slow screenshot spent its time, and how large it came out.
    console.info(
      `[relay] ${options.element ? 'element' : options.full ? 'full page' : 'viewport'} screenshot, ${encoding.format}: ${Math.round(performance.now() - started)}ms, ${Math.round((data.length * 3) / 4 / 1024)} KB`,
    );
    return { dataUrl: `data:image/${encoding.format};base64,${data}` };
  } finally {
    await release(tabId);
  }
}

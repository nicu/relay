// What Relay captured from a browser tab (docs/plans/browser-bridge.md ›
// Captures): kept in `userData/captures`, on this computer only, and shown in
// the app through the `relay-capture:` scheme, which serves nothing else.

/** `relay-capture://file/<id>`: a capture Relay saved. */
export const CAPTURE_SCHEME = 'relay-capture';

const CAPTURE_HOST = 'file';

/** A capture's id: a UUID, so no request can name another path. */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isCaptureId = (id: string) => ID.test(id);

/** Where the app draws a capture from. */
export const captureUrl = (id: string) =>
  `${CAPTURE_SCHEME}://${CAPTURE_HOST}/${id}`;

/** The capture a `relay-capture:` URL names, or null for anything else. */
export function parseCaptureUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== `${CAPTURE_SCHEME}:`) return null;
    if (parsed.hostname !== CAPTURE_HOST) return null;
    if (parsed.search || parsed.hash) return null;
    const id = parsed.pathname.slice(1);
    return isCaptureId(id) ? id : null;
  } catch {
    return null;
  }
}

/** What every capture records. */
interface CaptureBase {
  id: string;
  /** The tab's URL and title when it was taken, or when recording began. */
  url: string;
  title?: string;
  /** Epoch ms. */
  at: number;
}

/** A screenshot Relay took of a tab. */
export interface ScreenshotCapture extends CaptureBase {
  kind: 'screenshot';
  /** How it's encoded: PNG (lossless), JPEG or WebP. */
  format: 'png' | 'jpeg' | 'webp';
  /** What it shows: the viewport, the whole page, or one element. */
  area: 'viewport' | 'page' | 'element';
  /** The element's selector or words, for `element`. */
  target?: string;
}

/**
 * A tab's network and console, recorded: a HAR (`<id>.har`, noise left out,
 * secrets redacted unless asked not to) and its console (`<id>.console.json`).
 */
export interface RecordingCapture extends CaptureBase {
  kind: 'recording';
  /** How long it ran, in seconds. */
  seconds: number;
  /** Requests in the HAR, and how many of them failed (an error, or 4xx/5xx). */
  requests: number;
  failed: number;
  /** Console errors (exceptions included) and warnings. */
  errors: number;
  warnings: number;
  /** Secrets were left as they were. */
  unredacted?: boolean;
}

export type Capture = ScreenshotCapture | RecordingCapture;

/** A recording in words, for its tile: `34 requests · 2 failed · 1 error`. */
export function recordingLine(capture: {
  requests: number;
  failed: number;
  errors: number;
}) {
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? '' : 's'}`;
  return [
    plural(capture.requests, 'request'),
    ...(capture.failed ? [`${capture.failed} failed`] : []),
    ...(capture.errors ? [plural(capture.errors, 'error')] : []),
  ].join(' · ');
}

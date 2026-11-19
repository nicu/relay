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

/** A screenshot Relay took of a tab. */
export interface Capture {
  id: string;
  kind: 'screenshot';
  /** How it's encoded: PNG (lossless), JPEG or WebP. */
  format: 'png' | 'jpeg' | 'webp';
  /** What it shows: the viewport, the whole page, or one element. */
  area: 'viewport' | 'page' | 'element';
  /** The element's selector or words, for `element`. */
  target?: string;
  /** A full page taller than a picture can be: its top only. */
  cut?: boolean;
  /** The tab's URL and title when it was taken. */
  url: string;
  title?: string;
  /** Epoch ms. */
  at: number;
}

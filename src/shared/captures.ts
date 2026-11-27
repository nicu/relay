// What Relay captured from a browser tab (docs/plans/browser-bridge.md ›
// Captures): kept in `userData/captures`, on this computer only, and shown in
// the app through the `relay-capture:` scheme, which serves nothing else.

import { plural } from './format';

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
  /** Who took it: an MCP client's name, Relay's Assistant, or you (the extension). */
  by?: string;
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
  /** What went wrong, in short, as the recording's tool said it. */
  summary?: {
    failed: string[];
    slowest: string[];
    firstErrors: string[];
    /** What the HAR left out, by why: `images: 41`. */
    dropped: Record<string, number>;
  };
}

/** A video of what a tab showed (`<id>.mp4`, or `.webm` where Chrome can't make MP4). */
export interface VideoCapture extends CaptureBase {
  kind: 'video';
  format: 'mp4' | 'webm';
  seconds: number;
  width: number;
  height: number;
  /** Bytes. */
  size: number;
  /** It stopped itself (the time limit, the tab closed): why. */
  ended?: string;
}

export type Capture = ScreenshotCapture | RecordingCapture | VideoCapture;

/** A video in words, for its tile: `0:42 · 1280×720 · 3.1 MB`. */
export function videoLine(capture: {
  seconds: number;
  width: number;
  height: number;
  size: number;
}) {
  const minutes = Math.floor(capture.seconds / 60);
  const seconds = String(capture.seconds % 60).padStart(2, '0');
  const megabytes = capture.size / (1024 * 1024);
  const size =
    megabytes >= 1
      ? `${megabytes.toFixed(1)} MB`
      : `${Math.max(1, Math.round(capture.size / 1024))} KB`;
  return `${minutes}:${seconds} · ${capture.width}×${capture.height} · ${size}`;
}

/** A recording in words, for its tile: `34 requests · 2 failed · 1 error`. */
export function recordingLine(capture: {
  requests: number;
  failed: number;
  errors: number;
}) {
  return [
    plural(capture.requests, 'request'),
    ...(capture.failed ? [`${capture.failed} failed`] : []),
    ...(capture.errors ? [plural(capture.errors, 'error')] : []),
  ].join(' · ');
}

/** A capture's file as an issue's attachment: its name there, and its type. */
export interface CaptureAttachment {
  name: string;
  type: string;
}

const ATTACHMENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  har: 'application/json',
  json: 'application/json',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

/**
 * What a capture's file is called on an issue (`screenshot 2026-11-27
 * 14-05-09.png`, `network …har`, `console …json`, `video …mp4`): its kind
 * and when, so several from one run sort together. Null for a file that
 * isn't one of a capture's.
 */
export function captureAttachment(
  capture: Pick<Capture, 'kind' | 'at'>,
  file: string,
): CaptureAttachment | null {
  const console = file.endsWith('.console.json');
  const extension = console ? 'json' : (file.split('.').pop() ?? '');
  const type = ATTACHMENT_TYPES[extension];
  if (!type) return null;
  const stamp = new Date(capture.at)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ')
    .replaceAll(':', '-');
  const kind = console
    ? 'console'
    : capture.kind === 'recording'
      ? 'network'
      : capture.kind;
  return { name: `${kind} ${stamp}.${extension}`, type };
}

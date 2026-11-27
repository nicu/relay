// The captures folder (docs/plans/browser-bridge.md › Captures): each
// screenshot a picture named by its id (PNG, JPEG or WebP), with a JSON beside
// it saying what it shows. On this computer only. Electron-free.

import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type { ShotFormat } from '../../shared/browser';
import {
  captureAttachment,
  isCaptureId,
  type Capture,
  type CaptureAttachment,
  type RecordingCapture,
  type ScreenshotCapture,
  type VideoCapture,
} from '../../shared/captures';

const EXTENSIONS: Record<ShotFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
};

export const MIME_TYPES: Record<ShotFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** What a picture's first bytes say it is; null for anything else. */
export function pictureFormat(bytes: Buffer): ShotFormat | null {
  if (
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'jpeg';
  if (
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'webp';
  return null;
}

/**
 * A picture's width and height from its header (PNG, JPEG, WebP); null
 * when it can't tell.
 */
export function pictureSize(
  bytes: Buffer,
): { width: number; height: number } | null {
  const format = pictureFormat(bytes);
  if (format === 'png' && bytes.toString('ascii', 12, 16) === 'IHDR')
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (format === 'webp') {
    const chunk = bytes.toString('ascii', 12, 16);
    if (chunk === 'VP8X')
      return {
        width: 1 + bytes.readUIntLE(24, 3),
        height: 1 + bytes.readUIntLE(27, 3),
      };
    if (chunk === 'VP8 ')
      return {
        width: bytes.readUInt16LE(26) & 0x3fff,
        height: bytes.readUInt16LE(28) & 0x3fff,
      };
    if (chunk === 'VP8L') {
      const bits = bytes.readUInt32LE(21);
      return {
        width: 1 + (bits & 0x3fff),
        height: 1 + ((bits >> 14) & 0x3fff),
      };
    }
    return null;
  }
  if (format === 'jpeg') {
    // The first start-of-frame marker holds the size.
    for (let at = 2; at + 9 < bytes.length;) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      const length = bytes.readUInt16BE(at + 2);
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      )
        return {
          height: bytes.readUInt16BE(at + 5),
          width: bytes.readUInt16BE(at + 7),
        };
      at += 2 + length;
    }
  }
  return null;
}

/** What a video's first bytes say it is; null for anything else. */
export function videoFormat(bytes: Buffer): 'mp4' | 'webm' | null {
  if (bytes.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])))
    return 'webm';
  return null;
}

export interface CaptureStore {
  /** Saves a screenshot (base64); what it is, and where. */
  saveScreenshot(
    base64: string,
    about: Omit<ScreenshotCapture, 'id' | 'kind' | 'at' | 'format'>,
  ): ScreenshotCapture & { path: string };
  /** Saves a recording's HAR and console; what it is, and where each is. */
  saveRecording(
    files: { har: unknown; console: unknown },
    about: Omit<RecordingCapture, 'id' | 'kind' | 'at'>,
  ): RecordingCapture & { path: string; consolePath: string };
  /** Saves a video; what it is, and where. */
  saveVideo(
    bytes: Buffer,
    about: Omit<VideoCapture, 'id' | 'kind' | 'at' | 'format' | 'size'>,
  ): VideoCapture & { path: string };
  /** A capture's file (a picture, a recording's HAR, a video), if this folder holds it. */
  pathOf(id: string): string | null;
  /** A capture's bytes and format, if it's one this folder holds. */
  read(id: string): { bytes: Buffer; format: ShotFormat } | null;
  /** A video's file and its type, for the app's player. */
  videoFile(id: string): { path: string; type: string; size: number } | null;
  /** Every capture this folder holds, newest first. */
  list(): Capture[];
  /**
   * A capture and its files as an issue's attachments (a recording's HAR
   * and console both), if this folder holds it.
   */
  attachable(id: string): {
    capture: Capture;
    files: (CaptureAttachment & { path: string })[];
  } | null;
  /**
   * Moves captures (each file and its record) aside, to `deleted/`, until
   * `restore` brings them back or `purge` hands them to the system's Trash;
   * the ones it moved.
   */
  remove(ids: string[]): string[];
  restore(ids: string[]): string[];
  /** What `remove` set aside: every file, for the Trash. */
  removed(): string[];
}

/** A capture's files besides its record: `<id>.<ext>`, `<id>.console.json`. */
const filesOf = (dir: string, id: string) =>
  readdirSync(dir).filter(
    (name) => name.startsWith(`${id}.`) && !name.endsWith('/'),
  );

export function createCaptureStore(options: {
  dir: string;
  now?: () => number;
  newId?: () => string;
}): CaptureStore {
  const { dir } = options;
  const now = options.now ?? Date.now;
  const newId = options.newId ?? randomUUID;

  const pathOf = (id: string) => {
    if (!isCaptureId(id)) return null;
    for (const extension of [
      ...Object.values(EXTENSIONS),
      'har',
      'mp4',
      'webm',
    ]) {
      const file = path.join(dir, `${id}.${extension}`);
      if (existsSync(file)) return file;
    }
    return null;
  };

  return {
    saveScreenshot(base64, about) {
      const bytes = Buffer.from(base64, 'base64');
      const format = pictureFormat(bytes);
      if (!format)
        throw new Error('The browser’s screenshot wasn’t a PNG, JPEG or WebP.');
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const capture: ScreenshotCapture = {
        id: newId(),
        kind: 'screenshot',
        format,
        ...about,
        at: now(),
      };
      const file = path.join(dir, `${capture.id}.${EXTENSIONS[format]}`);
      writeFileSync(file, bytes, { mode: 0o600 });
      writeFileSync(
        path.join(dir, `${capture.id}.json`),
        `${JSON.stringify(capture, null, 2)}\n`,
        { mode: 0o600 },
      );
      return { ...capture, path: file };
    },
    saveRecording(files, about) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const capture: RecordingCapture = {
        id: newId(),
        kind: 'recording',
        ...about,
        at: now(),
      };
      const har = path.join(dir, `${capture.id}.har`);
      const console = path.join(dir, `${capture.id}.console.json`);
      writeFileSync(har, JSON.stringify(files.har, null, 2), { mode: 0o600 });
      writeFileSync(console, JSON.stringify(files.console, null, 2), {
        mode: 0o600,
      });
      writeFileSync(
        path.join(dir, `${capture.id}.json`),
        `${JSON.stringify(capture, null, 2)}\n`,
        { mode: 0o600 },
      );
      return { ...capture, path: har, consolePath: console };
    },
    saveVideo(bytes, about) {
      const format = videoFormat(bytes);
      if (!format) throw new Error('The browser’s video wasn’t MP4 or WebM.');
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const capture: VideoCapture = {
        id: newId(),
        kind: 'video',
        format,
        size: bytes.length,
        ...about,
        at: now(),
      };
      const file = path.join(dir, `${capture.id}.${format}`);
      writeFileSync(file, bytes, { mode: 0o600 });
      writeFileSync(
        path.join(dir, `${capture.id}.json`),
        `${JSON.stringify(capture, null, 2)}\n`,
        { mode: 0o600 },
      );
      return { ...capture, path: file };
    },
    pathOf,
    read(id) {
      const file = pathOf(id);
      if (!file) return null;
      const bytes = readFileSync(file);
      const format = pictureFormat(bytes);
      return format ? { bytes, format } : null;
    },
    videoFile(id) {
      const file = pathOf(id);
      if (!file) return null;
      const extension = path.extname(file).slice(1);
      if (extension !== 'mp4' && extension !== 'webm') return null;
      return {
        path: file,
        type: extension === 'mp4' ? 'video/mp4' : 'video/webm',
        size: statSync(file).size,
      };
    },
    list() {
      if (!existsSync(dir)) return [];
      const captures: Capture[] = [];
      for (const name of readdirSync(dir)) {
        const id = name.slice(0, -'.json'.length);
        if (!name.endsWith('.json') || !isCaptureId(id)) continue;
        try {
          const record = JSON.parse(
            readFileSync(path.join(dir, name), 'utf8'),
          ) as Capture;
          if (record.id === id && pathOf(id)) captures.push(record);
        } catch {
          // A record half written, or not ours: left out.
        }
      }
      return captures.sort((a, b) => b.at - a.at);
    },
    attachable(id) {
      if (!isCaptureId(id) || !pathOf(id)) return null;
      let capture: Capture;
      try {
        capture = JSON.parse(
          readFileSync(path.join(dir, `${id}.json`), 'utf8'),
        ) as Capture;
      } catch {
        return null;
      }
      if (capture.id !== id) return null;
      const files = filesOf(dir, id)
        .filter((name) => name !== `${id}.json`)
        .sort()
        .flatMap((name) => {
          const attachment = captureAttachment(capture, name);
          return attachment
            ? [{ ...attachment, path: path.join(dir, name) }]
            : [];
        });
      return { capture, files };
    },
    remove(ids) {
      const aside = path.join(dir, DELETED);
      const moved: string[] = [];
      for (const id of ids) {
        if (!isCaptureId(id) || !pathOf(id)) continue;
        mkdirSync(aside, { recursive: true, mode: 0o700 });
        for (const name of filesOf(dir, id))
          renameSync(path.join(dir, name), path.join(aside, name));
        moved.push(id);
      }
      return moved;
    },
    restore(ids) {
      const aside = path.join(dir, DELETED);
      if (!existsSync(aside)) return [];
      const back: string[] = [];
      for (const id of ids) {
        if (!isCaptureId(id)) continue;
        const names = filesOf(aside, id);
        for (const name of names)
          renameSync(path.join(aside, name), path.join(dir, name));
        if (names.length > 0) back.push(id);
      }
      return back;
    },
    removed() {
      const aside = path.join(dir, DELETED);
      if (!existsSync(aside)) return [];
      return readdirSync(aside).map((name) => path.join(aside, name));
    },
  };
}

/** Where removed captures wait until the app quits (then the Trash). */
const DELETED = 'deleted';

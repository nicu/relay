// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { captureUrl, parseCaptureUrl } from '../../../shared/captures';
import {
  createCaptureStore,
  pictureFormat,
  pictureSize,
  videoFormat,
} from '../captures';

const ID = '0f8b2c1e-4a7d-4c3b-9e2f-1a2b3c4d5e6f';
/** The smallest PNG: its signature and nothing much else. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);

let dir: string;
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const store = () => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-captures-'));
  return createCaptureStore({ dir, now: () => 1000, newId: () => ID });
};

describe('captures', () => {
  it('keeps a screenshot with what it shows', () => {
    const captures = store();
    const saved = captures.saveScreenshot(PNG.toString('base64'), {
      area: 'element',
      target: '#rooms',
      url: 'http://localhost:3000/',
      title: 'Book',
    });
    expect(saved).toEqual({
      id: ID,
      kind: 'screenshot',
      format: 'png',
      area: 'element',
      target: '#rooms',
      url: 'http://localhost:3000/',
      title: 'Book',
      at: 1000,
      path: path.join(dir, `${ID}.png`),
    });
    expect(captures.read(ID)).toEqual({ bytes: PNG, format: 'png' });
    expect(
      JSON.parse(readFileSync(path.join(dir, `${ID}.json`), 'utf8')),
    ).toMatchObject({ id: ID, url: 'http://localhost:3000/' });
  });

  it('keeps only PNGs, and serves only ids it holds', () => {
    const captures = store();
    expect(() =>
      captures.saveScreenshot(Buffer.from('<svg/>').toString('base64'), {
        area: 'viewport',
        url: '',
      }),
    ).toThrow('wasn’t a PNG');
    expect(captures.read(ID)).toBeNull();
    expect(captures.pathOf('../../etc/passwd')).toBeNull();
  });

  it('names a capture by its id alone in its URL', () => {
    expect(captureUrl(ID)).toBe(`relay-capture://file/${ID}`);
    expect(parseCaptureUrl(captureUrl(ID))).toBe(ID);
    expect(parseCaptureUrl(`relay-capture://file/${ID}?x=1`)).toBeNull();
    expect(parseCaptureUrl('relay-capture://file/..%2F..%2Fsecret')).toBeNull();
    expect(parseCaptureUrl(`jira-attachment://file/${ID}`)).toBeNull();
  });

  it('keeps PNG, JPEG and WebP, each by its first bytes, with its size', () => {
    const png = Buffer.alloc(24);
    PNG.copy(png);
    png.write('IHDR', 12, 'ascii');
    png.writeUInt32BE(1280, 16);
    png.writeUInt32BE(14_000, 20);
    expect(pictureFormat(png)).toBe('png');
    expect(pictureSize(png)).toEqual({ width: 1280, height: 14_000 });

    // A JPEG: start, a quantization table, then its frame (height, width).
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11,
      0x08, 0x02, 0x58, 0x03, 0x20, 0x03, 0, 0, 0, 0, 0, 0,
    ]);
    expect(pictureFormat(jpeg)).toBe('jpeg');
    expect(pictureSize(jpeg)).toEqual({ width: 800, height: 600 });

    // A WebP with an extended header: width and height less one, 24 bits.
    const webp = Buffer.alloc(30);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBP', 8, 'ascii');
    webp.write('VP8X', 12, 'ascii');
    webp.writeUIntLE(1799, 24, 3);
    webp.writeUIntLE(5430, 27, 3);
    expect(pictureFormat(webp)).toBe('webp');
    expect(pictureSize(webp)).toEqual({ width: 1800, height: 5431 });

    expect(pictureFormat(Buffer.from('<svg/>'))).toBeNull();
  });

  it('saves a WebP under its own name', () => {
    const captures = store();
    const webp = Buffer.alloc(30);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBP', 8, 'ascii');
    const saved = captures.saveScreenshot(webp.toString('base64'), {
      area: 'page',
      url: '',
    });
    expect(saved.format).toBe('webp');
    expect(saved.path).toBe(path.join(dir, `${ID}.webp`));
    expect(captures.read(ID)?.format).toBe('webp');
  });

  it('keeps a recording’s HAR and console beside its record', () => {
    const captures = store();
    const saved = captures.saveRecording(
      {
        har: { log: { entries: [] } },
        console: [{ level: 'error', text: 'x' }],
      },
      {
        url: 'http://localhost:3000/',
        seconds: 12,
        requests: 3,
        failed: 1,
        errors: 1,
        warnings: 0,
      },
    );
    expect(saved).toMatchObject({ id: ID, kind: 'recording', requests: 3 });
    expect(saved.path).toBe(path.join(dir, `${ID}.har`));
    expect(JSON.parse(readFileSync(saved.consolePath, 'utf8'))).toEqual([
      { level: 'error', text: 'x' },
    ]);
    expect(captures.pathOf(ID)).toBe(saved.path);
    // Not a picture: the scheme serves none of it.
    expect(captures.read(ID)).toBeNull();
  });

  it('keeps a video as MP4 or WebM, by its first bytes', () => {
    const mp4 = Buffer.alloc(32);
    mp4.write('ftyp', 4, 'ascii');
    expect(videoFormat(mp4)).toBe('mp4');
    expect(videoFormat(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]))).toBe('webm');
    expect(videoFormat(Buffer.from('nope'))).toBeNull();

    const captures = store();
    const saved = captures.saveVideo(mp4, {
      url: 'http://localhost:3000/',
      seconds: 42,
      width: 1280,
      height: 720,
    });
    expect(saved).toMatchObject({
      kind: 'video',
      format: 'mp4',
      size: 32,
      seconds: 42,
    });
    expect(saved.path).toBe(path.join(dir, `${ID}.mp4`));
    expect(captures.pathOf(ID)).toBe(saved.path);
    expect(() =>
      captures.saveVideo(Buffer.from('nope'), {
        url: '',
        seconds: 1,
        width: 2,
        height: 2,
      }),
    ).toThrow('wasn’t MP4 or WebM');
  });

  it('lists captures newest first, and sets one aside until it’s restored', () => {
    let next = 0;
    const ids = [
      '0f8b2c1e-4a7d-4c3b-9e2f-000000000001',
      '0f8b2c1e-4a7d-4c3b-9e2f-000000000002',
    ];
    dir = mkdtempSync(path.join(tmpdir(), 'relay-captures-'));
    let at = 1000;
    const captures = createCaptureStore({
      dir,
      now: () => (at += 1000),
      newId: () => ids[next++],
    });
    captures.saveScreenshot(PNG.toString('base64'), {
      area: 'viewport',
      url: 'a',
    });
    captures.saveRecording(
      { har: {}, console: [] },
      { url: 'b', seconds: 1, requests: 0, failed: 0, errors: 0, warnings: 0 },
    );
    expect(captures.list().map((c) => c.id)).toEqual([ids[1], ids[0]]);

    expect(captures.remove([ids[1], 'not-an-id'])).toEqual([ids[1]]);
    expect(captures.list().map((c) => c.id)).toEqual([ids[0]]);
    expect(captures.pathOf(ids[1])).toBeNull();
    // Its HAR, console and record wait aside, for the Trash.
    expect(
      captures
        .removed()
        .map((file) => path.basename(file))
        .sort(),
    ).toEqual([`${ids[1]}.console.json`, `${ids[1]}.har`, `${ids[1]}.json`]);

    expect(captures.restore([ids[1]])).toEqual([ids[1]]);
    expect(captures.list().map((c) => c.id)).toEqual([ids[1], ids[0]]);
    expect(captures.removed()).toEqual([]);
  });
});

describe('a capture as attachments', () => {
  it('names a recording’s HAR and console by kind and when', () => {
    const captures = store();
    captures.saveRecording(
      { har: { log: { entries: [] } }, console: [] },
      { url: 'a', seconds: 1, requests: 0, failed: 0, errors: 0, warnings: 0 },
    );
    expect(captures.attachable(ID)?.files).toEqual([
      {
        name: 'console 1970-01-01 00-00-01.json',
        type: 'application/json',
        path: path.join(dir, `${ID}.console.json`),
      },
      {
        name: 'network 1970-01-01 00-00-01.har',
        type: 'application/json',
        path: path.join(dir, `${ID}.har`),
      },
    ]);
  });

  it('has none for a capture it doesn’t hold', () => {
    expect(store().attachable(ID)).toBeNull();
  });
});

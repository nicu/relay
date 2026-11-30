// @vitest-environment node
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_VIDEO_BYTES,
  MAX_VIEWED_BYTES,
  attachmentUrl,
} from '../../../shared/attachments';
import type { Attachment } from '../../../shared/data/models';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import type { JiraClient } from '../../jira';
import { countingFetch } from '../../jira/requests';
import { refused } from '../../sync/__tests__/issue-data-harness';
import { testDatabase } from '../../../test/db';
import { createReadCache } from '../../sync/read-cache';
import { createAttachmentCache } from '../cache';
import { createAttachmentServer } from '../serve';
import { relay, save } from '../videos';

vi.mock('electron', () => {
  throw new Error('Serving attachments must not import electron.');
});

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3,
]);
const MP4 = new TextEncoder().encode('\0\0\0\x20ftypisom-then-video-bytes');
const HTML = new TextEncoder().encode('<html><script>steal()</script></html>');

const attachment = (fields: Partial<Attachment> = {}): Attachment => ({
  id: '10',
  filename: 'file.png',
  mimeType: 'image/png',
  size: PNG.length,
  createdAt: 0,
  ...fields,
});

const video = (fields: Partial<Attachment> = {}) =>
  attachment({
    mimeType: 'video/mp4',
    filename: 'clip.mp4',
    size: MP4.length,
    ...fields,
  });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-attachments-'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  // The cache writes a file once its answer is sent, so one can land while
  // the folder goes (ENOTEMPTY): tried again until it's gone.
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
});

function setup(files: Attachment[] = [attachment()]) {
  const prefs = { ...DEFAULT_PREFERENCES };
  const online = { value: true };
  const held = new Map<
    string,
    { name: string; type: string; size: number; path: string }
  >();
  const getAttachmentContent = vi.fn(async (): Promise<unknown> => PNG);
  const getAttachmentThumbnail = vi.fn(async (): Promise<unknown> => PNG);
  const client = {
    issueAttachments: { getAttachmentContent, getAttachmentThumbnail },
    sendRequest: vi.fn(),
  } as unknown as JiraClient;
  const cache = createAttachmentCache({
    dir,
    prefs: () => prefs,
    changed: () => undefined,
  });
  const server = createAttachmentServer({
    client: () => client,
    online: () => online.value,
    prefs: () => prefs,
    cache,
    reads: createReadCache(testDatabase()),
    issueDetails: {
      attachment: (id) => files.find((file) => file.id === id) ?? null,
    },
    pendingFiles: {
      pathOf: (id: string) => held.get(id)?.path ?? null,
      held: (id: string) => held.get(id) ?? null,
    } as never,
  });
  return {
    server,
    cache,
    client,
    prefs,
    online,
    held,
    getAttachmentContent,
    getAttachmentThumbnail,
  };
}

const get = (url: string, headers: Record<string, string> = {}) =>
  new Request(url.replace(/^jira-attachment:/, 'http:'), { headers });

/** What the scheme gets: a Request whose url keeps the custom scheme. */
const ask = (
  server: ReturnType<typeof setup>['server'],
  url: string,
  init: { method?: string; headers?: Record<string, string> } = {},
) => {
  const request = get(url, init.headers);
  return server.handle(
    new Proxy(request, {
      get: (target, key) => {
        if (key === 'url') return url;
        if (key === 'method') return init.method ?? 'GET';
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }),
  );
};

const bytesOf = async (response: Response) =>
  new Uint8Array(await response.arrayBuffer());

const full = (id = '10') => attachmentUrl(id, 'full');

describe('what’s refused', () => {
  it('answers only GET', async () => {
    const { server } = setup();
    const answer = await ask(server, full(), { method: 'POST' });
    expect(answer.status).toBe(405);
  });

  it('takes numeric ids and local uuids only', async () => {
    const { server, getAttachmentContent } = setup();
    for (const url of [
      'jira-attachment://file/../../secrets/full',
      'jira-attachment://file/10abc/full',
      'jira-attachment://file/..%2F10/full',
      'jira-attachment://file/10/original',
      'jira-attachment://other/10/full',
      'http://file/10/full',
    ]) {
      expect((await ask(server, url)).status).toBe(404);
    }
    expect(getAttachmentContent).not.toHaveBeenCalled();
  });

  it('serves only files Jira listed on a stored issue', async () => {
    const { server, getAttachmentContent } = setup();
    expect((await ask(server, full('999'))).status).toBe(404);
    expect(getAttachmentContent).not.toHaveBeenCalled();
  });

  it('never serves a type it doesn’t show, whatever its bytes', async () => {
    const { server, getAttachmentContent } = setup([
      attachment({ mimeType: 'image/svg+xml' }),
      attachment({ id: '11', mimeType: 'text/html' }),
    ]);
    expect((await ask(server, full())).status).toBe(404);
    expect((await ask(server, full('11'))).status).toBe(404);
    expect(getAttachmentContent).not.toHaveBeenCalled();
  });

  it('refuses a file too big for the viewer, before asking Jira', async () => {
    const { server, getAttachmentContent } = setup([
      attachment({ size: MAX_VIEWED_BYTES + 1 }),
      video({ id: '11', size: MAX_VIDEO_BYTES + 1 }),
    ]);
    expect((await ask(server, full())).status).toBe(413);
    expect((await ask(server, full('11'))).status).toBe(413);
    expect(getAttachmentContent).not.toHaveBeenCalled();
  });

  it('refuses a "PNG" whose bytes aren’t, and keeps nothing', async () => {
    const { server, cache, getAttachmentContent } = setup();
    getAttachmentContent.mockResolvedValue(HTML);
    expect((await ask(server, full())).status).toBe(404);
    expect(existsSync(cache.fileOf('10', 'full'))).toBe(false);
  });

  it('refuses a real image over the size limit, and keeps nothing', async () => {
    const { server, cache, getAttachmentContent } = setup();
    const huge = new Uint8Array(MAX_VIEWED_BYTES + 1);
    huge.set(PNG);
    getAttachmentContent.mockResolvedValue(huge);
    expect((await ask(server, full())).status).toBe(404);
    expect(existsSync(cache.fileOf('10', 'full'))).toBe(false);
  });

  it('refuses what’s cached if its bytes aren’t an image', async () => {
    const { server, cache, getAttachmentContent } = setup();
    writeFileSync(cache.fileOf('10', 'full'), HTML);
    getAttachmentContent.mockResolvedValue(HTML);
    expect((await ask(server, full())).status).toBe(404);
  });

  it('says 502 when Jira fails', async () => {
    const { server, getAttachmentContent } = setup();
    getAttachmentContent.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect((await ask(server, full())).status).toBe(502);
  });
});

describe('images', () => {
  it('serves by the bytes, not nosniffable, kept by no one but the cache', async () => {
    const { server } = setup();
    const answer = await ask(server, full());
    expect(answer.status).toBe(200);
    expect(answer.headers.get('Content-Type')).toBe('image/png');
    expect(answer.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(answer.headers.get('Cache-Control')).toBe('no-store');
    expect(await bytesOf(answer)).toEqual(PNG);
  });

  it('takes the type from the bytes, not Jira’s label', async () => {
    const { server } = setup([attachment({ mimeType: 'image/jpeg' })]);
    const answer = await ask(server, full());
    expect(answer.headers.get('Content-Type')).toBe('image/png');
  });

  it('reads Jira once, then the disk', async () => {
    const { server, getAttachmentContent } = setup();
    await bytesOf(await ask(server, full()));
    const again = await ask(server, full());
    expect(await bytesOf(again)).toEqual(PNG);
    expect(getAttachmentContent).toHaveBeenCalledTimes(1);
  });

  it('shares one download between requests at once', async () => {
    const { server, getAttachmentContent } = setup();
    await Promise.all([ask(server, full()), ask(server, full())]);
    expect(getAttachmentContent).toHaveBeenCalledTimes(1);
  });

  it('caches nothing with the cache off', async () => {
    const { server, cache, prefs } = setup();
    prefs.cacheAttachments = false;
    expect((await ask(server, full())).status).toBe(200);
    expect(existsSync(cache.fileOf('10', 'full'))).toBe(false);
  });

  it('falls back to the small image when there’s no thumbnail', async () => {
    const { server, getAttachmentThumbnail, getAttachmentContent } = setup();
    getAttachmentThumbnail.mockRejectedValue(refused(404, 'no thumbnail'));
    const answer = await ask(server, attachmentUrl('10', 'thumb'));
    expect(answer.status).toBe(200);
    expect(getAttachmentContent).toHaveBeenCalledTimes(1);
  });

  it('never falls back for a large one', async () => {
    const { server, getAttachmentThumbnail, getAttachmentContent } = setup([
      attachment({ size: 6 * 1024 * 1024 }),
    ]);
    getAttachmentThumbnail.mockRejectedValue(refused(404, 'no thumbnail'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const answer = await ask(server, attachmentUrl('10', 'thumb'));
    expect(answer.status).toBe(502);
    expect(getAttachmentContent).not.toHaveBeenCalled();
  });

  it('is 404 offline, with no request', async () => {
    const { server, online, getAttachmentContent } = setup();
    online.value = false;
    expect((await ask(server, full())).status).toBe(404);
    expect(getAttachmentContent).not.toHaveBeenCalled();
  });

  it('serves a file held in the app from disk only', async () => {
    const id = `local:${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}`;
    const { server, held, getAttachmentContent } = setup([]);
    const file = path.join(dir, 'held.png');
    writeFileSync(file, PNG);
    held.set(id, {
      name: 'held.png',
      type: 'image/png',
      size: PNG.length,
      path: file,
    });
    expect(await bytesOf(await ask(server, full(id)))).toEqual(PNG);
    expect(getAttachmentContent).not.toHaveBeenCalled();
  });

  it('asks once for a thumbnail a video hasn’t', async () => {
    const { server, getAttachmentThumbnail } = setup([video()]);
    getAttachmentThumbnail.mockRejectedValue(refused(404, 'no thumbnail'));
    const thumb = attachmentUrl('10', 'thumb');
    expect((await ask(server, thumb)).status).toBe(404);
    expect((await ask(server, thumb)).status).toBe(404);
    expect(getAttachmentThumbnail).toHaveBeenCalledTimes(1);
  });
});

describe('what Jira answered, asked again', () => {
  it('holds a failed image', async () => {
    const { server, getAttachmentContent } = setup();
    getAttachmentContent.mockRejectedValue(new Error('Jira fell over'));
    for (let i = 0; i < 3; i++) await ask(server, full());
    expect(getAttachmentContent).toHaveBeenCalledTimes(1);
  });

  it('holds a file that isn’t an image', async () => {
    const { server, getAttachmentContent } = setup();
    getAttachmentContent.mockResolvedValue(HTML);
    for (let i = 0; i < 3; i++) await ask(server, full());
    expect(getAttachmentContent).toHaveBeenCalledTimes(1);
  });

  it('keeps an image in memory with the disk cache off', async () => {
    const { server, prefs, getAttachmentContent } = setup();
    prefs.cacheAttachments = false;
    for (let i = 0; i < 3; i++) await ask(server, full());
    expect(getAttachmentContent).toHaveBeenCalledTimes(1);
  });

  it('tries no other size after a server error', async () => {
    const { server, getAttachmentThumbnail, getAttachmentContent } = setup();
    getAttachmentThumbnail.mockRejectedValue(refused(503, 'Busy'));
    await ask(server, attachmentUrl('10', 'thumb'));
    expect(getAttachmentContent).not.toHaveBeenCalled();
  });

  it('holds a failed video, however often the player asks', async () => {
    const { server, getAttachmentContent, client } = setup([video()]);
    getAttachmentContent.mockRejectedValue(new Error('Jira fell over'));
    vi.mocked(client.sendRequest).mockRejectedValue(new Error('No'));
    for (let i = 0; i < 4; i++)
      await ask(server, full(), { headers: { Range: 'bytes=0-9' } });
    expect(getAttachmentContent).toHaveBeenCalledTimes(1);
    expect(client.sendRequest).toHaveBeenCalledTimes(1);
  });
});

describe('videos on disk', () => {
  const cached = () => {
    const context = setup([video()]);
    writeFileSync(context.cache.fileOf('10', 'full'), MP4);
    return context;
  };

  it('serves the whole file, typed by its bytes', async () => {
    const { server } = cached();
    const answer = await ask(server, full());
    expect(answer.status).toBe(200);
    expect(answer.headers.get('Content-Type')).toBe('video/mp4');
    expect(answer.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(answer.headers.get('Accept-Ranges')).toBe('bytes');
    expect(await bytesOf(answer)).toEqual(MP4);
  });

  it('serves a range', async () => {
    const { server } = cached();
    const answer = await ask(server, full(), {
      headers: { Range: 'bytes=4-7' },
    });
    expect(answer.status).toBe(206);
    expect(answer.headers.get('Content-Range')).toBe(`bytes 4-7/${MP4.length}`);
    expect(answer.headers.get('Content-Length')).toBe('4');
    expect(new TextDecoder().decode(await bytesOf(answer))).toBe('ftyp');
  });

  it('answers 416 for a range past the end', async () => {
    const { server } = cached();
    const answer = await ask(server, full(), {
      headers: { Range: 'bytes=9999-' },
    });
    expect(answer.status).toBe(416);
    expect(answer.headers.get('Content-Range')).toBe(`bytes */${MP4.length}`);
    expect(answer.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('refuses a file on disk that isn’t a video', async () => {
    const { server, cache } = setup([video()]);
    writeFileSync(cache.fileOf('10', 'full'), HTML);
    expect((await ask(server, full())).status).toBe(404);
  });
});

describe('videos from Jira', () => {
  /** A client whose requests go through the real fetch path to `answer`. */
  const streamed = (
    file: Attachment,
    answer: (init: RequestInit & { headers?: object }) => Response,
  ) => {
    const context = setup([file]);
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) =>
      answer(init),
    );
    const url = `https://site.test/rest/api/3/attachment/content/${file.id}`;
    context.getAttachmentContent.mockImplementation(async () =>
      countingFetch(url, {}),
    );
    context.client.sendRequest = (async (options: {
      headers?: Record<string, string>;
    }) => countingFetch(url, { headers: options.headers })) as never;
    return context;
  };

  const rangeOf = (init: RequestInit) =>
    (init.headers as Record<string, string> | undefined)?.Range;

  it('downloads the whole file, checked, into the cache', async () => {
    const { server, cache } = streamed(
      video(),
      () => new Response(MP4, { status: 200 }),
    );
    const answer = await ask(server, full());
    expect(answer.status).toBe(200);
    expect(await bytesOf(answer)).toEqual(MP4);
    await vi.waitFor(() =>
      expect(existsSync(cache.fileOf('10', 'full'))).toBe(true),
    );
    expect(readdirSync(dir).filter((f) => f.endsWith('.part'))).toEqual([]);
  });

  it('never keeps or serves what isn’t a video, and remembers it', async () => {
    const { server, cache } = streamed(
      video({ size: HTML.length }),
      () => new Response(HTML, { status: 200 }),
    );
    expect((await ask(server, full())).status).toBe(404);
    await vi.waitFor(() =>
      expect(readdirSync(dir).filter((f) => f.includes('.part'))).toEqual([]),
    );
    expect(existsSync(cache.fileOf('10', 'full'))).toBe(false);
    expect((await ask(server, full())).status).toBe(404);
  });

  it('passes through a range Jira answers exactly', async () => {
    const { server } = streamed(video({ size: 1000 }), (init) => {
      const range = rangeOf(init);
      return range
        ? new Response(MP4.slice(4, 8), {
            status: 206,
            headers: { 'Content-Range': 'bytes 4-7/1000' },
          })
        : new Response(new ReadableStream({ start() {} }), { status: 200 });
    });
    const answer = await ask(server, full(), {
      headers: { Range: 'bytes=4-7' },
    });
    expect(answer.status).toBe(206);
    expect(answer.headers.get('Content-Range')).toBe('bytes 4-7/1000');
    expect(answer.headers.get('Content-Type')).toBe('video/mp4');
    expect(new TextDecoder().decode(await bytesOf(answer))).toBe('ftyp');
  });

  it('checks a range from the file’s start like a download', async () => {
    const { server } = streamed(video({ size: 1000 }), (init) => {
      const range = rangeOf(init);
      return range
        ? new Response(HTML.slice(0, 16), {
            status: 206,
            headers: { 'Content-Range': 'bytes 0-15/1000' },
          })
        : new Response(new ReadableStream({ start() {} }), { status: 200 });
    });
    const answer = await ask(server, full(), {
      headers: { Range: 'bytes=0-15' },
    });
    expect(answer.status).toBe(404);
  });
});

describe('relay', () => {
  const reader = (chunks: Uint8Array[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }).getReader();

  it('sends what was read first, then the rest', async () => {
    const stream = relay(
      reader([new Uint8Array([3, 4])]),
      [new Uint8Array([1, 2])],
      4,
    );
    expect(await bytesOf(new Response(stream))).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );
  });

  it('fails a stream cut short', async () => {
    const stream = relay(reader([new Uint8Array(2)]), [], 4);
    await expect(new Response(stream).arrayBuffer()).rejects.toThrow(
      'range cut short',
    );
  });

  it('fails a stream longer than the range', async () => {
    const stream = relay(reader([new Uint8Array(5)]), [], 4);
    await expect(new Response(stream).arrayBuffer()).rejects.toThrow(
      'more than the range asked for',
    );
  });
});

describe('save', () => {
  it('stops past the largest video the app plays', async () => {
    const cancelled = vi.fn();
    const chunk = { byteLength: MAX_VIDEO_BYTES + 1 } as Uint8Array;
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => controller.enqueue(chunk),
      cancel: cancelled,
    });
    await expect(save(body, path.join(dir, 'big.part'))).rejects.toThrow(
      'larger than any video',
    );
    expect(cancelled).toHaveBeenCalled();
  });
});

describe('filling the cache', () => {
  it('stores an image’s thumbnail and full file once', async () => {
    const { server, cache, getAttachmentContent } = setup();
    expect(await server.fill('10')).toBe(true);
    expect(existsSync(cache.fileOf('10', 'thumb'))).toBe(true);
    expect(existsSync(cache.fileOf('10', 'full'))).toBe(true);
    await server.fill('10');
    expect(getAttachmentContent).toHaveBeenCalledTimes(1);
  });

  it('stores only a video’s thumbnail', async () => {
    const { server, cache } = setup([video()]);
    await server.fill('10');
    expect(existsSync(cache.fileOf('10', 'thumb'))).toBe(true);
    expect(existsSync(cache.fileOf('10', 'full'))).toBe(false);
  });

  it('refuses what it doesn’t show, or with the cache off', async () => {
    const { server, prefs } = setup([
      attachment(),
      attachment({ id: '11', mimeType: 'application/pdf' }),
    ]);
    expect(await server.fill('11')).toBe(false);
    expect(await server.fill('999')).toBe(false);
    prefs.cacheAttachments = false;
    expect(await server.fill('10')).toBe(false);
  });
});

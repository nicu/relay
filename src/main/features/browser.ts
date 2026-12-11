// The browser bridge (docs/plans/browser-bridge.md): the app's, whichever
// account shows. Relay listens for the Chrome extension's native host, keeps
// what it reports in store `browser.status`, and runs the `browser.*`
// commands MCP and anything else drive pages with. Which sites the extension
// acts on is the extension's alone.

import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { app, clipboard, ClipboardItem, nativeImage, protocol } from 'electron';
import type { AppContext } from '../core/context';
import { errorRefs } from '../errors/log';
import { isEqual } from '../../shared/equal';
import {
  NO_BROWSER,
  shotArea,
  siteOf,
  tabRef,
  VIDEO_DEFAULTS,
  type VideoStopped,
  type BrowserStatus,
  type PageTool,
} from '../../shared/browser';
import { BrowserBridge, NOT_CONNECTED, NO_SITE_ON } from '../browser/bridge';
import { browserSocketPath } from '../browser/host';
import { MIME_TYPES } from '../browser/captures';
import {
  CAPTURE_SCHEME,
  parseCaptureUrl,
  videoLine,
} from '../../shared/captures';
import {
  consoleOf,
  recordingSummary,
  redactUrl,
  toHar,
} from '../../shared/har';
import { hostFiles, hostPlaces, type HostCommand } from '../browser/install';
import { checkWebLink } from '../outbound/links';
import { COMMAND_EFFECTS } from '../../shared/reach';
import {
  isCommandId,
  paramsOfCommand,
  type CommandId,
} from '../../shared/commands';

/** A command an allowed site's call may run: one that acts in the browser. */
const isBrowserCall = (id: string): id is CommandId =>
  isCommandId(id) && COMMAND_EFFECTS[id] === 'browser';
import { errorMessage } from '../../shared/errors';

/** Said with an empty list, which a model otherwise can't see (`lean`). */
const NO_TOOLS =
  'This page exposes no WebMCP tools right now. Asking again won’t change that: the page registers tools itself (some only after a step, or on another page). browser_wait_for_tools waits for them.';

/** Said when `browser.open` is asked for anything but a web page. */
const NOT_A_PAGE =
  'Only an http or https link to a web page opens in the browser (no user name or password in it).';

/** The longest the user's turn may be waited for (a payment): 30 minutes. */
const MAX_HANDOFF_S = 30 * 60;
/** How often the user's page is looked at while it's their turn. */
const HANDOFF_POLL_MS = 1000;

/** How often a page is asked for its tools while waiting for them. */
const POLL_MS = 300;
/** How long a wait for a page's tools lasts unless asked otherwise. */
const WAIT_MS = 10_000;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const names = (tools: PageTool[]) => tools.map((tool) => tool.name).sort();

/** A video file, whole or the byte range asked for (`Range: bytes=a-b`). */
function videoResponse(
  video: { path: string; type: string; size: number },
  range: string | null,
) {
  const headers = {
    'Content-Type': video.type,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };
  const asked = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!asked) {
    return new Response(new Uint8Array(readFileSync(video.path)), {
      headers: { ...headers, 'Content-Length': String(video.size) },
    });
  }
  const last = video.size - 1;
  // `bytes=-500` asks for the last 500.
  const start = asked[1]
    ? Number(asked[1])
    : Math.max(0, video.size - Number(asked[2] || 0));
  const end = asked[1] && asked[2] ? Math.min(Number(asked[2]), last) : last;
  if (start > end || start > last)
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${video.size}` },
    });
  const bytes = Buffer.alloc(end - start + 1);
  const file = openSync(video.path, 'r');
  try {
    readSync(file, bytes, 0, bytes.length, start);
  } finally {
    closeSync(file);
  }
  return new Response(new Uint8Array(bytes), {
    status: 206,
    headers: {
      ...headers,
      'Content-Range': `bytes ${start}-${end}/${video.size}`,
      'Content-Length': String(bytes.length),
    },
  });
}

export function registerBrowser(
  context: AppContext,
  options: { userData: string; host: HostCommand },
) {
  const { commands, stores, outbound, scope } = context;
  const platform = process.platform;
  const home = homedir();

  const localAppData = process.env.LOCALAPPDATA;
  const places = () =>
    hostPlaces({
      platform,
      home,
      userData: options.userData,
      ...(localAppData ? { localAppData } : {}),
      exists: existsSync,
    });

  /** The browsers whose manifest names this app's launcher. */
  const installedFor = () => {
    const found = places();
    if (!found || !existsSync(found.launcher)) return [];
    return found.manifests
      .filter((m) => {
        try {
          // Another copy of Relay (dev or packaged) may have written it.
          return (
            JSON.parse(readFileSync(m.path, 'utf8')).path === found.launcher
          );
        } catch {
          return false;
        }
      })
      .map((m) => m.browser);
  };

  let error: string | undefined;
  const status = (): BrowserStatus => {
    const browsers = installedFor();
    return {
      ...NO_BROWSER,
      installed: browsers.length > 0,
      browsers,
      connections: bridge.connected(),
      tabs: bridge.tabs().length,
      ...(error ? { error } : {}),
    };
  };
  const publish = () => stores.set('browser.status', status());

  const bridge = new BrowserBridge({
    socketPath: browserSocketPath(options.userData),
    onChange: publish,
    // The user said Done in the popup: the wait for them ends.
    onHandoffDone: (tab) => handoffDone.get(tab)?.(),
    // Stopped in the browser (its popup, the time limit): kept, and said.
    onVideoReady: (tab, video) =>
      void takeVideo(tab, video, 'You, in the extension').then(
        ({ capture }) =>
          commands.run(
            'app.toast',
            {
              message: `Saved a ${videoLine(capture)} video of ${capture.title ?? capture.url}.`,
              // Stopped in the browser, so Relay may be out of sight: it stays
              // until it's closed or opened.
              sticky: true,
              action: {
                label: 'Open',
                command: 'browser.openCapture',
                params: { id: capture.id },
              },
            },
            null,
          ),
        (failure: unknown) =>
          context.errors.record({
            source: 'outbound',
            command: 'browser video',
            message: `A browser video couldn’t be kept: ${errorMessage(failure)}`,
            ref: errorRefs.browserVideo,
          }),
      ),
  });
  stores.define('browser.status', NO_BROWSER);
  bridge.start().then(publish, (failure: unknown) => {
    error = `Relay couldn’t listen for the browser extension: ${errorMessage(failure)}`;
    context.errors.record({
      source: 'outbound',
      command: 'browser bridge',
      message: error,
      ref: errorRefs.browserListen,
    });
    publish();
  });
  scope.add(() => void bridge.stop());

  commands.handle('browser.install', async (_params, origin) => {
    const plan = hostFiles({
      platform,
      home,
      userData: options.userData,
      ...(localAppData ? { localAppData } : {}),
      host: options.host,
      exists: existsSync,
    });
    if (!plan.ok) throw new Error(plan.error);
    await outbound.writeFiles(plan.files);
    if (plan.registry.length > 0)
      await outbound.setRegistryValues(plan.registry);
    publish();
    await commands.run(
      'app.toast',
      {
        message:
          'Chrome extension ready: turn it on for a site from its button.',
      },
      origin.window,
    );
    return { browsers: plan.browsers };
  });

  /** The tabs being recorded, by Relay's tab id. */
  const recording = new Set<string>();
  commands.handle('browser.tabs', () => {
    const browsers = bridge.connected().length;
    const tabs = bridge
      .tabs()
      .map((t) => (recording.has(t.id) ? { ...t, recording: true } : t));
    if (tabs.length > 0) return { browsers, tabs };
    return {
      browsers,
      tabs,
      note: browsers === 0 ? NOT_CONNECTED : NO_SITE_ON,
    };
  });

  const readTools = async (tab: string) => {
    const { url, tools } = await bridge.call(tab, 'tools', {});
    return { tab, url, tools };
  };
  commands.handle('browser.pageTools', async ({ tab }) => {
    const read = await readTools(tab);
    return read.tools.length > 0 ? read : { ...read, note: NO_TOOLS };
  });

  /**
   * Asks the page for its tools until it has some, other than `except`'s;
   * a page that's loading (or between pages) can't answer, and is asked again.
   */
  const waitForTools = async (
    tab: string,
    except: string[] | undefined,
    timeoutMs: number,
  ) => {
    const before = except ? [...except].sort() : null;
    const deadline = Date.now() + timeoutMs;
    let last: { url: string; tools: PageTool[] } = { url: '', tools: [] };
    let failure: unknown = null;
    for (;;) {
      try {
        last = await readTools(tab);
        failure = null;
        const changed = before === null || !isEqual(names(last.tools), before);
        if (last.tools.length > 0 && changed)
          return { tab, ...last, timedOut: false };
      } catch (problem) {
        // Gone for good: no use asking again.
        if (!bridge.tab(tab) && bridge.connected().length === 0) throw problem;
        failure = problem;
      }
      if (Date.now() >= deadline) {
        if (failure && !last.url) throw failure;
        return { tab, ...last, timedOut: true };
      }
      await sleep(POLL_MS);
    }
  };
  commands.handle('browser.waitForTools', ({ tab, except, timeoutMs }) =>
    waitForTools(tab, except, timeoutMs ?? WAIT_MS),
  );

  // Navigation (docs/plans/browser-bridge.md › Navigation): only to sites
  // the extension is on for, which it checks; then the page's tools.
  const landed = async (tab: string) => {
    const read = await waitForTools(tab, undefined, WAIT_MS);
    return {
      tab,
      url: read.url,
      tools: read.tools,
      ...(read.tools.length === 0 ? { note: NO_TOOLS } : {}),
    };
  };
  commands.handle('browser.open', async ({ url: asked, tab }) => {
    // Only a web page, checked as every link that leaves the app is
    // (docs/security.md › Links): the parsed link goes, never the text.
    const url = checkWebLink(asked)?.href;
    if (!url) throw new Error(NOT_A_PAGE);
    if (tab) {
      await bridge.call(tab, 'open', { url });
      return landed(tab);
    }
    const { connection, result } = await bridge.callAny('open', { url });
    return landed(tabRef(connection, result.tabId));
  });
  // The page as an agent reads it, and trusted input on it (the extension
  // checks the site is on).
  commands.handle('browser.snapshot', async ({ tab }) => ({
    tab,
    ...(await bridge.call(tab, 'snapshot', {})),
  }));
  commands.handle('browser.act', async ({ tab, act }) => ({
    tab,
    ...(await bridge.call(tab, 'act', { act })),
  }));
  commands.handle('browser.back', async ({ tab }) => {
    await bridge.call(tab, 'back', {});
    return landed(tab);
  });

  // The sites AI assistants may act on without asking (`browserSites`):
  // the review's "Let … act on host" adds one and runs the call that asked.
  const setSites = (
    sites: string[],
    window: Parameters<typeof commands.run>[2],
  ) =>
    commands.run('settings.set', { key: 'browserSites', value: sites }, window);
  commands.handle('browser.allowSite', async ({ host, then }, from) => {
    const site = siteOf(`https://${host}`);
    if (!site) throw new Error(`“${host}” isn’t a site.`);
    const next = then?.command;
    if (next !== undefined && !isBrowserCall(next))
      throw new Error(`${next} doesn’t act in the browser.`);
    const sites = stores.get('app.preferences').browserSites;
    if (!sites.includes(site)) await setSites([...sites, site], from.window);
    if (next === undefined) return null;
    return (
      (await commands.run(next, paramsOfCommand(next, then?.params), null)) ??
      null
    );
  });
  commands.handle('browser.forgetSite', async ({ host }, from) => {
    // Named as allowSite keeps it (`WWW.Example.com` is `example.com`).
    const site = siteOf(`https://${host}`) ?? host;
    const sites = stores.get('app.preferences').browserSites;
    if (sites.includes(site))
      await setSites(
        sites.filter((one) => one !== site),
        from.window,
      );
  });

  // A hand-off: the user's turn in the tab, until the page moves on, they
  // say Done (the popup), or the time is up.
  const handoffDone = new Map<string, () => void>();
  commands.handle(
    'browser.waitForUser',
    async ({ tab, message, timeoutSeconds }, origin) => {
      const limit =
        Math.min(MAX_HANDOFF_S, Math.max(10, timeoutSeconds ?? 600)) * 1000;
      const before = await readTools(tab).catch(() => null);
      const was = before ? names(before.tools) : null;
      let done = false;
      handoffDone.set(tab, () => {
        done = true;
      });
      await bridge.call(tab, 'handoff', { message });
      await commands.run(
        'app.toast',
        {
          message: `Your turn in the browser: ${message}`,
          sticky: true,
        },
        origin.window,
      );
      const deadline = Date.now() + limit;
      let now = before ?? { url: '', tools: [] as PageTool[] };
      let ended: 'page changed' | 'done' | 'timed out' = 'timed out';
      try {
        while (Date.now() < deadline) {
          if (done) {
            ended = 'done';
            break;
          }
          await sleep(HANDOFF_POLL_MS);
          const read = await readTools(tab).catch(() => null);
          if (!read) continue;
          now = read;
          const moved =
            (before && read.url !== before.url) ||
            (was !== null &&
              read.tools.length > 0 &&
              !isEqual(names(read.tools), was));
          if (moved) {
            ended = 'page changed';
            break;
          }
        }
      } finally {
        handoffDone.delete(tab);
        await bridge.call(tab, 'handoffEnd', {}).catch(() => undefined);
      }
      await commands.run(
        'app.toast',
        {
          message:
            ended === 'timed out'
              ? 'The agent stopped waiting for you in the browser.'
              : 'Back to the agent in the browser.',
        },
        origin.window,
      );
      if (ended === 'done') now = await readTools(tab).catch(() => now);
      return { tab, url: now.url, tools: now.tools, ended };
    },
  );

  commands.handle('browser.pageCall', async ({ tab, tool, input }) => {
    const done = await bridge.call(tab, 'call', { tool, input: input ?? {} });
    // A new page registers its tools once it has loaded: wait for them.
    const after = done.navigated
      ? await waitForTools(tab, undefined, WAIT_MS)
      : await readTools(tab).catch(() => ({ url: done.url, tools: [] }));
    return {
      tab,
      result: done.result,
      navigated: done.navigated,
      url: after.url || done.url,
      tools: after.tools,
      ...(after.tools.length === 0 ? { note: NO_TOOLS } : {}),
    };
  });

  // Captures (docs/plans/browser-bridge.md › Captures): kept in userData,
  // drawn through `relay-capture:`, which serves only what this folder holds.
  const captures = context.captures.store;
  // Deleted captures wait in the folder while undo may want them; once the
  // app quits (or, after a crash, when it starts) they go to the Trash.
  const toTrash = () => {
    const held = captures.removed();
    if (held.length > 0) void outbound.trash(held).catch(() => undefined);
  };
  toTrash();
  scope.on(app, 'will-quit', toTrash);
  context.scope.add(() => protocol.unhandle(CAPTURE_SCHEME));
  protocol.handle(CAPTURE_SCHEME, (request) => {
    const refuse = (status: number) => new Response(null, { status });
    if (request.method !== 'GET') return refuse(405);
    const id = parseCaptureUrl(request.url);
    if (!id) return refuse(404);
    // A video, a range at a time as the player asks (seeking).
    const video = captures.videoFile(id);
    if (video) return videoResponse(video, request.headers.get('range'));
    const found = captures.read(id);
    if (!found) return refuse(404);
    return new Response(new Uint8Array(found.bytes), {
      headers: {
        'Content-Type': MIME_TYPES[found.format],
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  });

  commands.handle('browser.screenshot', async ({ tab, by, ...area }) => {
    const { dataUrl } = await bridge.call(tab, 'screenshot', area);
    const base64 = /^data:image\/(?:png|jpeg|webp);base64,(.+)$/.exec(
      dataUrl,
    )?.[1];
    if (!base64) throw new Error('The browser didn’t send a picture.');
    const shown = bridge.tab(tab);
    const target = area.selector ?? area.text;
    const { path: file, ...capture } = captures.saveScreenshot(base64, {
      area: shotArea(area),
      ...(target ? { target } : {}),
      ...(by ? { by } : {}),
      url: shown?.url ?? '',
      ...(shown?.title ? { title: shown.title } : {}),
    });
    context.captures.changed();
    return { tab, capture, path: file };
  });

  // Recordings (docs/plans/browser-bridge.md › Network and console): the
  // extension collects; the HAR, its filters and redaction are Relay's.
  commands.handle('browser.recordStart', async ({ tab, bodies }) => {
    await bridge.call(tab, 'recordStart', { bodies: bodies ?? false });
    recording.add(tab);
    return { tab, recording: true as const };
  });

  commands.handle('browser.recordStop', async ({ tab, by, ...options }) => {
    const raw = await bridge.call(tab, 'recordStop', {});
    recording.delete(tab);
    const { har, kept, dropped } = toHar(raw, options, {
      name: 'Relay',
      version: app.getVersion(),
    });
    // What's returned and shown (the summary, the capture's address) is
    // redacted whatever was asked: `redact: false` keeps secrets in the
    // HAR file only.
    const summary = recordingSummary(raw, kept, dropped, options);
    const redact = options.redact !== false;
    const {
      path: file,
      consolePath,
      ...capture
    } = captures.saveRecording(
      { har, console: consoleOf(raw, options) },
      {
        url: redactUrl(raw.url, options.redactNames),
        ...(raw.title ? { title: raw.title } : {}),
        seconds: summary.seconds,
        requests: summary.requests,
        failed: summary.failed.length + (summary.moreFailed ?? 0),
        errors: summary.console.errors,
        warnings: summary.console.warnings,
        ...(redact ? {} : { unredacted: true }),
        ...(by ? { by } : {}),
        summary: {
          failed: summary.failed,
          slowest: summary.slowest,
          firstErrors: summary.console.firstErrors,
          dropped: summary.dropped as Record<string, number>,
        },
      },
    );
    context.captures.changed();
    return { tab, capture, path: file, consolePath, summary };
  });

  // Videos (docs/plans/browser-bridge.md › Video): the extension records,
  // Relay takes the file in chunks and keeps it.
  commands.handle('browser.videoStart', async ({ tab, ...options }) => {
    await bridge.call(tab, 'videoStart', { ...VIDEO_DEFAULTS, ...options });
    return { tab, recording: true as const };
  });

  async function takeVideo(tab: string, video: VideoStopped, by?: string) {
    const parts: Buffer[] = [];
    for (let index = 0; index < video.chunks; index++) {
      const { data } = await bridge.call(tab, 'videoChunk', {
        videoId: video.videoId,
        index,
        last: index === video.chunks - 1,
      });
      parts.push(Buffer.from(data, 'base64'));
    }
    const { path: file, ...capture } = captures.saveVideo(
      Buffer.concat(parts),
      {
        url: video.url,
        ...(video.title ? { title: video.title } : {}),
        seconds: video.seconds,
        width: video.width,
        height: video.height,
        ...(video.ended ? { ended: video.ended } : {}),
        ...(by ? { by } : {}),
      },
    );
    context.captures.changed();
    return { tab, capture, path: file };
  }

  commands.handle('browser.videoStop', async ({ tab, by }) =>
    takeVideo(tab, await bridge.call(tab, 'videoStop', {}), by),
  );

  commands.handle('captures.showFolder', async () => {
    mkdirSync(context.captures.dir, { recursive: true, mode: 0o700 });
    await outbound.openPath(context.captures.dir);
  });

  commands.handle('browser.copyCapture', async ({ id }, origin) => {
    const found = captures.read(id);
    if (!found) return;
    // As PNG, which every app pastes.
    const picture = nativeImage.createFromBuffer(found.bytes);
    if (picture.isEmpty()) {
      await commands.run(
        'app.toast',
        {
          message: 'This screenshot can’t be copied: open it instead.',
        },
        origin.window,
      );
      return;
    }
    await clipboard.write([
      new ClipboardItem({
        'image/png': new Blob([new Uint8Array(picture.toPNG())], {
          type: 'image/png',
        }),
      }),
    ]);
    await commands.run(
      'app.toast',
      { message: 'Copied the screenshot.' },
      origin.window,
    );
  });

  commands.handle('browser.openCapture', async ({ id }) => {
    const file = captures.pathOf(id);
    if (!file) return;
    // No app opens it (a HAR, often): the file in Finder instead.
    const failed = await outbound.openPath(file);
    if (failed) outbound.showItemInFolder(file);
  });

  commands.handle('browser.revealCapture', ({ id }) => {
    const file = captures.pathOf(id);
    if (file) outbound.showItemInFolder(file);
  });

  return { bridge };
}

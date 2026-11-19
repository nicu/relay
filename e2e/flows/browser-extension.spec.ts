// The browser bridge end to end (docs/plans/browser-bridge.md › Tests): the
// real extension (extension/dist, `npm run extension`) in Playwright's
// Chromium, the real native host (.vite/build/browser-host.cjs), and a real
// BrowserBridge here in Relay's place, on the demo booking page. Chromium
// reads native hosts from its own profile, so nothing reaches the user's
// Chrome or Relay.

import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { chmodSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import {
  EXTENSION_ID,
  NATIVE_HOST,
  VIDEO_DEFAULTS,
} from '../../src/shared/browser';
import { BrowserBridge } from '../../src/main/browser/bridge';
import { pictureSize, videoFormat } from '../../src/main/browser/captures';
import { REDACTED, toHar } from '../../src/shared/har';

const ROOT = path.resolve(__dirname, '../..');
const EXTENSION = path.join(ROOT, 'extension/dist');
const HOST = path.join(ROOT, '.vite/build/browser-host.cjs');
const DEMO = path.join(ROOT, 'extension/demo/booking.html');

let dir: string;
let bridge: BrowserBridge;
let server: http.Server;
let site: string;
let context: BrowserContext;

test.beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'relay-ext-'));

  // Relay's side: the bridge on a socket of the test's own.
  const socket = path.join(dir, 'browser.sock');
  bridge = new BrowserBridge({ socketPath: socket });
  await bridge.start();

  // The demo page, served on loopback (WebMCP wants https or a local host).
  server = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end(readFileSync(DEMO));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  site = `http://127.0.0.1:${port}/booking.html`;

  // The extension, allowed loopback up front: Chrome's prompt to turn a site
  // on is a click no test can make.
  const extension = path.join(dir, 'extension');
  cpSync(EXTENSION, extension, { recursive: true });
  const manifest = JSON.parse(
    readFileSync(path.join(extension, 'manifest.json'), 'utf8'),
  );
  manifest.host_permissions = ['http://127.0.0.1/*'];
  writeFileSync(
    path.join(extension, 'manifest.json'),
    JSON.stringify(manifest),
  );

  // The native host in Chromium's profile, started by a launcher pointing it
  // at the test's socket.
  const profile = path.join(dir, 'profile');
  const launcher = path.join(dir, 'browser-host');
  writeFileSync(
    launcher,
    `#!/bin/sh\nRELAY_BROWSER_SOCKET='${socket}' exec '${process.execPath}' '${HOST}' "$@"\n`,
  );
  chmodSync(launcher, 0o700);
  mkdirSync(path.join(profile, 'NativeMessagingHosts'), { recursive: true });
  writeFileSync(
    path.join(profile, 'NativeMessagingHosts', `${NATIVE_HOST}.json`),
    JSON.stringify({
      name: NATIVE_HOST,
      description: 'Relay browser bridge (test)',
      path: launcher,
      type: 'stdio',
      allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
    }),
  );

  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--enable-features=WebMCPTesting',
    ],
  });
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker'));
  expect(worker.url()).toContain(EXTENSION_ID);
  // On for loopback, as the popup's switch would set it.
  await worker.evaluate(() =>
    chrome.storage.local.set({ rules: [{ pattern: '127.0.0.1', on: true }] }),
  );
});

test.afterAll(async () => {
  await context?.close();
  await bridge?.stop();
  server?.close();
  rmSync(dir, { recursive: true, force: true });
});

/**
 * The demo's tab, once the extension reports it to Relay: a new one (the
 * last test's closed tab, at the same address, may still be listed for a
 * moment).
 */
async function demoTab() {
  const before = new Set(bridge.tabs().map((tab) => tab.id));
  const page = await context.newPage();
  await page.goto(site);
  const opened = () =>
    bridge.tabs().find((tab) => tab.url === site && !before.has(tab.id));
  await expect.poll(() => opened()?.id, { timeout: 15_000 }).toBeTruthy();
  return { page, tab: opened()!.id };
}

const decoded = (dataUrl: string) =>
  Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');

test('the extension reports a site that is on, and pictures its page', async () => {
  const { page, tab } = await demoTab();
  expect(bridge.connected()).toHaveLength(1);
  const viewport = page.viewportSize()!;

  const shown = await bridge.call(tab, 'screenshot', {});
  expect(shown.dataUrl).toMatch(/^data:image\/png;base64,/);
  expect(pictureSize(decoded(shown.dataUrl))?.width).toBeGreaterThan(0);

  // A whole page taller than the screen, in one capture, as WebP; the
  // page left scrolled where it was.
  await page.evaluate(() => {
    document.body.style.minHeight = '3000px';
    scrollTo(0, 500);
  });
  const whole = await bridge.call(tab, 'screenshot', {
    fullPage: true,
    format: 'webp',
    quality: 85,
  });
  expect(whole.dataUrl).toMatch(/^data:image\/webp;base64,/);
  const size = pictureSize(decoded(whole.dataUrl));
  expect(size?.width).toBe(viewport.width);
  expect(size?.height).toBeGreaterThanOrEqual(3000);
  expect(await page.evaluate(() => scrollY)).toBe(500);

  // One element, by the words it shows.
  const element = await bridge.call(tab, 'screenshot', {
    text: 'Harbor Hotel',
  });
  const box = pictureSize(decoded(element.dataUrl));
  expect(box!.height).toBeLessThan(viewport.height);

  // An element that isn't there is said as such.
  await expect(
    bridge.call(tab, 'screenshot', { text: 'No such words here' }),
  ).rejects.toThrow('Nothing on this page shows “No such words here”.');
  await page.close();
});

test('a page’s WebMCP tools are read and run through the bridge', async () => {
  const { page, tab } = await demoTab();
  const supported = await page.evaluate(() => 'modelContext' in document);
  test.skip(
    !supported,
    'This Chromium has no document.modelContext: WebMCP is off in it.',
  );

  const { tools } = await bridge.call(tab, 'tools', {});
  expect(tools.map((tool) => tool.name)).toEqual(['search_rooms']);

  const searched = await bridge.call(tab, 'call', {
    tool: 'search_rooms',
    input: { checkIn: '2026-12-01', checkOut: '2026-12-03', guests: 2 },
  });
  expect(JSON.parse(searched.result!).nights).toBe(2);
  const next = await bridge.call(tab, 'tools', {});
  expect(next.tools.map((tool) => tool.name).sort()).toEqual([
    'change_dates',
    'select_room',
  ]);
  await page.close();
});

test('a recording keeps the network and console, noise out, secrets redacted', async () => {
  const { page, tab } = await demoTab();
  await bridge.call(tab, 'recordStart', { bodies: true });
  await page.evaluate(async () => {
    console.error('Booking failed: no rooms');
    await fetch('/api/book?token=t1', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer secret',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ guest: 'Sam', password: 'pw' }),
    });
    await fetch('https://www.google-analytics.com/g/collect').catch(
      () => undefined,
    );
  });
  // A screenshot while recording shares the tab's debugger session.
  const shot = await bridge.call(tab, 'screenshot', {});
  expect(shot.dataUrl).toMatch(/^data:image\/png;base64,/);
  const recorded = await bridge.call(tab, 'recordStop', {});
  expect(recorded.console.map((line) => line.text)).toContain(
    'Booking failed: no rooms',
  );
  const { har, dropped } = toHar(recorded);
  const book = har.log.entries.find((e) => e.request.url.includes('/api/book'));
  expect(book?.request.method).toBe('POST');
  expect(book?.request.url).toContain(`token=${encodeURIComponent(REDACTED)}`);
  expect(book?.request.headers).toContainEqual({
    name: 'Authorization',
    value: REDACTED,
  });
  expect(JSON.parse(book!.request.postData!.text)).toEqual({
    guest: 'Sam',
    password: REDACTED,
  });
  // The demo server answers every path with the page: its body was kept.
  expect(book?.response.content.text).toContain('Harbor Hotel');
  expect(dropped.analytics).toBe(1);
  await page.close();
});

test('a video records what the tab shows, handed over in chunks', async () => {
  const { page, tab } = await demoTab();
  await bridge.call(tab, 'videoStart', VIDEO_DEFAULTS);
  // A page that keeps painting: a counter and a colour that change.
  await page.evaluate(async () => {
    const shown = document.createElement('h2');
    document.body.prepend(shown);
    for (let i = 0; i < 20; i++) {
      shown.textContent = `Frame ${i}`;
      document.body.style.background = i % 2 ? '#fde' : '#def';
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  });
  expect(bridge.tabs().find((t) => t.id === tab)?.video).toBe(true);
  const video = await bridge.call(tab, 'videoStop', {});
  expect(video.seconds).toBeGreaterThanOrEqual(1);
  expect(video.width).toBeGreaterThan(0);
  const parts: Buffer[] = [];
  for (let index = 0; index < video.chunks; index++) {
    const { data } = await bridge.call(tab, 'videoChunk', {
      videoId: video.videoId,
      index,
      last: index === video.chunks - 1,
    });
    parts.push(Buffer.from(data, 'base64'));
  }
  const bytes = Buffer.concat(parts);
  expect(bytes.length).toBe(video.size);
  // MP4 where this Chrome can make it; WebM otherwise (Chromium without
  // its H.264 encoder).
  expect(videoFormat(bytes)).toBe(
    video.type.startsWith('video/mp4') ? 'mp4' : 'webm',
  );
  console.info(
    `video: ${video.type}, ${video.width}×${video.height}, ${bytes.length} bytes`,
  );
  await page.close();
});

test('a page opens, goes back, and hands a step to the user', async () => {
  const { page, tab } = await demoTab();
  // Another page on the site, in the same tab: Back returns to the demo.
  const other = site.replace('booking.html', 'other.html');
  const opened = await bridge.call(tab, 'open', { url: other });
  expect(opened.url).toBe(other);
  await expect.poll(() => page.url()).toBe(other);
  await bridge.call(tab, 'back', {});
  await expect.poll(() => page.url()).toBe(site);

  // A new tab, opened with no tab to go by.
  const { connection, result } = await bridge.callAny('open', { url: other });
  expect(connection).toBe('c1');
  expect(result.url).toBe(other);

  // A site that's off isn't opened, nor anything that isn't a web page.
  await expect(
    bridge.call(tab, 'open', { url: 'https://example.com/' }),
  ).rejects.toThrow('off for example.com');
  await expect(
    bridge.call(tab, 'open', { url: 'chrome://settings' }),
  ).rejects.toThrow('isn’t a web page');

  // The user's turn: the badge says so until it ends.
  const worker = context.serviceWorkers()[0];
  const tabId = Number(tab.split('.')[1]);
  const badge = () =>
    worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId);
  await bridge.call(tab, 'handoff', { message: 'Pay with the test card.' });
  await expect.poll(badge).toBe('!');
  await bridge.call(tab, 'handoffEnd', {});
  await expect.poll(badge).not.toBe('!');
  await page.close();
});

test('a site that is off is refused by the extension', async () => {
  const { page, tab } = await demoTab();
  const worker = context.serviceWorkers()[0];
  await worker.evaluate(() =>
    chrome.storage.local.set({ rules: [{ pattern: '127.0.0.1', on: false }] }),
  );
  await expect(bridge.call(tab, 'tools', {})).rejects.toThrow(
    'off for 127.0.0.1',
  );
  await worker.evaluate(() =>
    chrome.storage.local.set({ rules: [{ pattern: '127.0.0.1', on: true }] }),
  );
  await page.close();
});

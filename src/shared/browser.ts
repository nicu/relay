// The browser bridge (docs/plans/browser-bridge.md): what Relay and the Chrome
// extension say to each other, through the native host. Plain JSON both
// ways; the host only reframes it.

import type { Recording } from './har';

/** The native messaging host's name, as the extension connects to it. */
export const NATIVE_HOST = 'com.relay.browser';

/** The extension's id, fixed by the `key` in extension/public/manifest.json. */
export const EXTENSION_ID = 'nnbhaodhgbaofbpflgccdabgmpnkocdl';

/** The socket the host connects to, in `userData` (a named pipe on Windows). */
export const BROWSER_SOCKET = 'browser.sock';

/** A tool a page registered with WebMCP (`document.modelContext.getTools()`). */
export interface PageTool {
  name: string;
  title?: string;
  description: string;
  /** JSON Schema of its input. */
  inputSchema?: unknown;
  annotations?: Record<string, unknown>;
}

/** A tab on a site the extension is on for. */
export interface BrowserTab {
  /** Relay's id for it: the connection's and Chrome's (`c1.42`). */
  id: string;
  url: string;
  title: string;
  /** The tab shown in its window. */
  active: boolean;
  /** Its tools when last read; empty while a page loads or has none. */
  tools: PageTool[];
  /** Its network and console are being recorded. */
  recording?: boolean;
  /** A video of it is being recorded. */
  video?: boolean;
}

/** A tab as the extension reports it: Chrome's own id. */
export type ExtensionTab = Omit<BrowserTab, 'id'> & { tabId: number };

/**
 * What a screenshot takes: the viewport (nothing named), the whole page
 * (`fullPage`), or one element, by CSS `selector` or by `text` (the
 * smallest element showing those words).
 */
export interface ShotArea {
  fullPage?: boolean;
  selector?: string;
  text?: string;
  /** PNG (lossless), JPEG or WebP; `shotEncoding` says the default. */
  format?: ShotFormat;
  /** 1–100, for JPEG and WebP. */
  quality?: number;
}

export type ShotFormat = 'png' | 'jpeg' | 'webp';

/**
 * How a screenshot is encoded unless asked: a whole page as WebP at 85
 * (as PNG, one is tens of megabytes), what shows or an element as PNG.
 */
export function shotEncoding(area: ShotArea): {
  format: ShotFormat;
  quality: number;
} {
  const page = shotArea(area) === 'page';
  const format = area.format ?? (page ? 'webp' : 'png');
  const quality = Math.min(100, Math.max(1, Math.round(area.quality ?? 85)));
  return { format, quality };
}

/** Which area a screenshot took, in words for its record. */
export const shotArea = (area: ShotArea): 'viewport' | 'page' | 'element' =>
  area.selector || area.text ? 'element' : area.fullPage ? 'page' : 'viewport';

/** What Relay asks the extension to do. */
export type BridgeMethod =
  | 'tools'
  | 'call'
  | 'screenshot'
  | 'recordStart'
  | 'recordStop'
  | 'videoStart'
  | 'videoStop'
  | 'videoChunk'
  | 'open'
  | 'back'
  | 'handoff'
  | 'handoffEnd'
  | 'snapshot'
  | 'act';

/**
 * What an agent does on a page with the debugger's trusted input, on an
 * element of its snapshot by `ref` (`[ref=12]`): click it, type into it
 * (focused first), press a key, scroll (it, or the page), or hover it.
 */
export type PageAct =
  | { do: 'click'; ref: number }
  | { do: 'type'; ref: number; text: string; submit?: boolean }
  | { do: 'key'; key: string }
  | { do: 'scroll'; ref?: number; down: number }
  | { do: 'hover'; ref: number };

/** A page as an agent reads it: its accessibility tree, a line per element. */
export interface PageSnapshot {
  url: string;
  title: string;
  /** `- button "Book" [ref=12]`, indented by depth; cut at `SNAPSHOT_MAX`. */
  outline: string;
  /** It went on past `SNAPSHOT_MAX` characters. */
  cut: boolean;
}

/** The longest snapshot handed over, in characters. */
export const SNAPSHOT_MAX = 24_000;

export interface BridgeParams {
  tools: { tabId: number };
  call: { tabId: number; tool: string; input: Record<string, unknown> };
  screenshot: { tabId: number } & ShotArea;
  /** Starts recording the tab's network and console; `bodies`: keep text responses. */
  recordStart: { tabId: number; bodies: boolean };
  recordStop: { tabId: number };
  /** Starts a video of what the tab shows, up to this size and frame rate. */
  videoStart: VideoOptions & { tabId: number };
  videoStop: { tabId: number };
  /** Opens a URL: in the tab, or (no tab) in a new one, on a site that's on. */
  open: { tabId?: number; url: string };
  back: { tabId: number };
  /** The user's turn in the tab (a payment): the popup says so, with Done. */
  handoff: { tabId: number; message: string };
  handoffEnd: { tabId: number };
  /** The page's accessibility tree as an outline, each element with its ref. */
  snapshot: { tabId: number };
  /** Trusted input on the page (`PageAct`); the snapshot after it. */
  act: { tabId: number; act: PageAct };
  /** A part of a stopped video's file; the last one lets it go. */
  videoChunk: { tabId: number; videoId: string; index: number; last: boolean };
}

/** A video's size and frame rate caps. */
export interface VideoOptions {
  maxWidth: number;
  maxHeight: number;
  fps: number;
}

export const VIDEO_DEFAULTS: VideoOptions = {
  maxWidth: 1280,
  maxHeight: 1280,
  fps: 30,
};

/** The longest a video runs before it stops itself. */
export const MAX_VIDEO_SECONDS = 600;

/** A stopped video, still in the extension: Relay asks for its chunks. */
export interface VideoStopped {
  videoId: string;
  /** `video/mp4;codecs=…`, or WebM where Chrome can't make MP4. */
  type: string;
  size: number;
  width: number;
  height: number;
  seconds: number;
  /** How many `videoChunk` calls hand it over. */
  chunks: number;
  url: string;
  title?: string;
  /** It stopped itself (the time limit, the tab closed): why. */
  ended?: string;
}

export interface BridgeResults {
  tools: { url: string; tools: PageTool[] };
  /**
   * The tool's result as the page returned it (a string), or null when it
   * navigated; `url` where the tab is now.
   */
  call: { result: string | null; navigated: boolean; url: string };
  /** A picture of the area, as a data URL. */
  screenshot: { dataUrl: string };
  recordStart: { recording: true };
  /** What was recorded, raw: Relay makes the HAR (shared/har.ts). */
  recordStop: Recording;
  videoStart: { recording: true };
  videoStop: VideoStopped;
  /** Base64. */
  videoChunk: { data: string };
  open: { tabId: number; url: string };
  back: { tabId: number };
  handoff: { waiting: true };
  handoffEnd: { waiting: false };
  snapshot: PageSnapshot;
  act: PageSnapshot;
}

/** Relay → extension. */
export type ToExtension = {
  type: 'call';
  id: number;
  method: BridgeMethod;
  params: BridgeParams[BridgeMethod];
};

/** Extension (or its host) → Relay. */
export type FromExtension =
  | { type: 'hello'; version: string; browser?: string }
  | { type: 'tabs'; tabs: ExtensionTab[] }
  /** A video stopped in the browser (its popup, the time limit): Relay takes it. */
  | { type: 'videoReady'; tabId: number; video: VideoStopped }
  /** The user is done with a hand-off (the popup's Done). */
  | { type: 'handoffDone'; tabId: number }
  | { type: 'reply'; id: number; ok: true; result: unknown }
  | { type: 'reply'; id: number; ok: false; error: string };

/** The host → extension: whether Relay answers on its socket. */
export interface RelayState {
  type: 'relay';
  connected: boolean;
}

/** Store `browser.status`. */
export interface BrowserStatus {
  /** The host's manifest is written for at least one browser. */
  installed: boolean;
  /** The browsers it was written for (`Google Chrome`, `Brave`, …). */
  browsers: string[];
  /** Extensions connected now, each with its version. */
  connections: { id: string; version: string; browser?: string }[];
  /** Tabs on sites the extension is on for, across connections. */
  tabs: number;
  error?: string;
}

export const NO_BROWSER: BrowserStatus = {
  installed: false,
  browsers: [],
  connections: [],
  tabs: 0,
};

/** A tab id Relay gives out: the connection's and Chrome's. */
export const tabRef = (connection: string, tabId: number) =>
  `${connection}.${tabId}`;

/** A tab id back into its connection and Chrome's id; null if malformed. */
export function parseTabRef(ref: string) {
  const match = /^(c\d+)\.(\d+)$/.exec(ref);
  return match ? { connection: match[1], tabId: Number(match[2]) } : null;
}

/**
 * The site a page is on, as a grant names it (`browserSites`): its host,
 * lower case, without `www.`; null for anything but an http or https page.
 */
export function siteOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
      return null;
    return parsed.hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

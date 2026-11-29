// The browser bridge (docs/plans/browser-bridge.md): pages open in Chrome,
// through Relay's extension, on the sites it's on for. What a page's tool
// takes and what an act does are the page's and the extension's to check.

import { z } from 'zod';
import { windowOnly } from '../../access';
import {
  command,
  mutation,
  noInput,
  oneOf,
  query,
  typed,
} from '../../operations';
import { topics } from '../../data/topics';
import type {
  BrowserTab,
  PageAct,
  PageSnapshot,
  PageTool,
  ShotFormat,
} from '../../browser';
import type {
  Capture,
  RecordingCapture,
  ScreenshotCapture,
  VideoCapture,
} from '../../captures';
import type { Noise, recordingSummary } from '../../har';

/** Relay's id for a tab (`tabRef`). */
const tab = z.string();

/** Who took it (`Capture.by`): an MCP client's name, Relay's Assistant. */
const by = z.string().optional();
const SHOT_FORMATS: Record<ShotFormat, true> = {
  png: true,
  jpeg: true,
  webp: true,
};

/** Where a tab is, and its page's tools then. */
type Landed = { tab: string; url: string; tools: PageTool[]; note?: string };

export const BROWSER_COMMANDS = {
  /**
   * The tabs on sites the extension is on for, each with its tools when
   * last read; with none, `note` says why (no browser connected, or no site
   * turned on).
   */
  'browser.tabs': command({
    effect: 'read',
    leftOut: 'browser',
    host: 'main',
    title: 'List browser tabs',
    input: noInput,
    output: typed<{ browsers: number; tabs: BrowserTab[]; note?: string }>(),
  }),
  /** A tab's WebMCP tools, read now. */
  'browser.pageTools': command({
    effect: 'read',
    leftOut: 'browser',
    host: 'main',
    title: 'Read a page’s tools',
    input: z.object({ tab }),
    output: typed<Landed>(),
  }),
  /**
   * Runs a page's tool with `input`: its result (null when it navigated),
   * where the tab is after, and the page's tools then (a new page's, once
   * it registered them).
   */
  'browser.pageCall': command({
    effect: 'external',
    leftOut: 'browser',
    host: 'main',
    title: 'Run a page’s tool',
    input: z.object({
      tab,
      tool: z.string(),
      input: z.record(z.string(), z.unknown()).optional(),
    }),
    output: typed<{
      tab: string;
      result: string | null;
      navigated: boolean;
      url: string;
      tools: PageTool[];
      note?: string;
    }>(),
  }),
  /**
   * Starts recording the tab's network and console (`bodies`: keep text
   * responses' bodies); Chrome's debugging bar shows until it stops.
   */
  'browser.recordStart': command({
    effect: 'browser',
    leftOut: 'browser',
    host: 'main',
    title: 'Record a browser tab',
    input: z.object({ tab, bodies: z.boolean().optional() }),
    output: typed<{ tab: string; recording: true }>(),
  }),
  /**
   * Starts a video of what the tab shows (up to `maxWidth` × `maxHeight` at
   * `fps`), until `browser.videoStop`, the extension's popup, or 10 minutes.
   */
  'browser.videoStart': command({
    effect: 'browser',
    leftOut: 'browser',
    host: 'main',
    title: 'Record a video of a browser tab',
    input: z.object({
      tab,
      maxWidth: z.number().optional(),
      maxHeight: z.number().optional(),
      fps: z.number().optional(),
    }),
    output: typed<{ tab: string; recording: true }>(),
  }),
  /**
   * Opens a URL on a site the extension is on for: in `tab`, or in a new
   * tab; the page's tools once it has them.
   */
  'browser.open': command({
    effect: 'browser',
    leftOut: 'browser',
    host: 'main',
    title: 'Open a page in the browser',
    // Checked as every link that leaves the app is (`checkWebLink`).
    input: z.object({ url: z.string(), tab: tab.optional() }),
    output: typed<Landed>(),
  }),
  /** The tab's page as an outline of its accessibility tree, each element with its ref. */
  'browser.snapshot': command({
    effect: 'read',
    leftOut: 'browser',
    host: 'main',
    title: 'Read a browser page',
    input: z.object({ tab }),
    output: typed<PageSnapshot & { tab: string }>(),
  }),
  /**
   * Trusted input on the tab's page (a click, typing, a key, a scroll, a
   * hover) on an element of its snapshot by ref; the snapshot after.
   */
  'browser.act': command({
    effect: 'browser',
    leftOut: 'browser',
    host: 'main',
    title: 'Act on a browser page',
    // The extension does it (an act it doesn't know does nothing), as before.
    input: z.object({ tab, act: typed<PageAct>() }),
    output: typed<PageSnapshot & { tab: string }>(),
  }),
  /**
   * Lets AI assistants act in the browser on `host` (`browserSites`) from
   * now on, then runs `then`, the browser call that asked: what approving
   * the review's "Let … act on host" does.
   */
  'browser.allowSite': command({
    effect: 'setup',
    leftOut: 'browser',
    host: 'main',
    title: 'Let assistants act on a site',
    input: z.object({
      host: z.string(),
      // Its params are parsed by that command's own schema when it runs.
      then: z
        .object({ command: z.string(), params: z.unknown().optional() })
        .optional(),
    }),
    output: typed<unknown>(),
  }),
  /** Takes `host` off the sites AI assistants may act on without asking. */
  'browser.forgetSite': command({
    effect: 'setup',
    leftOut: 'browser',
    host: 'main',
    title: 'Stop assistants acting on a site',
    input: z.object({ host: z.string() }),
  }),
  /** Goes back a page in the tab; that page's tools. */
  'browser.back': command({
    effect: 'browser',
    leftOut: 'browser',
    host: 'main',
    title: 'Go back in a browser tab',
    input: z.object({ tab }),
    output: typed<Landed>(),
  }),
  /**
   * Attaches a capture's files to an issue, through the outbox (a
   * recording's HAR and console both): the names they have there. A
   * recording that kept its secrets is refused.
   */
  'captures.attach': command({
    effect: 'jira',
    leftOut: 'files',
    host: 'main',
    title: 'Attach capture to issue',
    input: z.object({ id: z.string(), key: z.string() }),
    output: typed<{ key: string; attached: string[] }>(),
  }),
  /**
   * Writes the extension's native host for every Chromium browser found
   * (macOS and Linux); the browsers it was written for.
   */
  'browser.install': command({
    host: 'main',
    title: 'Connect Chrome extension',
    palette: {
      section: 'app',
      keywords: 'browser chrome brave edge webmcp native host bridge',
    },
    input: noInput,
    output: typed<{ browsers: string[] }>(),
  }),
  /**
   * Waits until the tab's page has tools (other than `except`, the names it
   * had), up to `timeoutMs` (10s by default); its tools then.
   */
  'browser.waitForTools': command({
    host: 'main',
    title: 'Wait for a page’s tools',
    input: z.object({
      tab,
      except: z.array(z.string()).optional(),
      timeoutMs: z.number().optional(),
    }),
    output: typed<{
      tab: string;
      url: string;
      tools: PageTool[];
      timedOut: boolean;
    }>(),
  }),
  /**
   * Pictures the tab (what it shows, the whole page, or one element) and
   * keeps it in Relay's captures folder (on this computer only); the
   * capture and its file.
   */
  'browser.screenshot': command({
    host: 'main',
    title: 'Screenshot a browser tab',
    // With the area (`ShotArea`): the extension pictures it.
    input: z.object({
      tab,
      by,
      fullPage: z.boolean().optional(),
      selector: z.string().optional(),
      text: z.string().optional(),
      /** PNG (lossless), JPEG or WebP; `shotEncoding` says the default. */
      // Not one of these: the default (`shotEncoding`).
      format: oneOf(SHOT_FORMATS).optional().catch(undefined),
      /** 1–100, for JPEG and WebP (clamped). */
      quality: z.number().optional(),
    }),
    output: typed<{ tab: string; capture: ScreenshotCapture; path: string }>(),
  }),
  /**
   * Stops recording: a HAR with the noise left out and secrets redacted (as
   * `HarOptions` say), and the console, kept in Relay's captures folder; the
   * capture, its files, and what went wrong in short.
   */
  'browser.recordStop': command({
    host: 'main',
    title: 'Stop recording a browser tab',
    // With the HAR's options (`HarOptions`).
    input: z.object({
      tab,
      by,
      /** Kinds of noise left out; `DEFAULT_NOISE` when not given. */
      // A kind it doesn't know leaves nothing out, as before.
      drop: typed<readonly Noise[]>().optional(),
      /**
       * URLs left out: a part of the URL (`/health`), or a regular expression
       * between slashes (`/\/v1\/(ping|beat)/`).
       */
      exclude: z.array(z.string()).optional(),
      /** Only these hosts (and their subdomains), when given. */
      only: z.array(z.string()).optional(),
      /** Secrets replaced by `[redacted]`; on unless false. */
      redact: z.boolean().optional(),
      /** More names to redact in headers, query strings and bodies. */
      redactNames: z.array(z.string()).optional(),
    }),
    output: typed<{
      tab: string;
      capture: RecordingCapture;
      path: string;
      consolePath: string;
      summary: ReturnType<typeof recordingSummary>;
    }>(),
  }),
  /** Stops it and keeps the video in Relay's captures folder: the capture and its file. */
  'browser.videoStop': command({
    host: 'main',
    title: 'Stop the video of a browser tab',
    input: z.object({ tab, by }),
    output: typed<{ tab: string; capture: VideoCapture; path: string }>(),
  }),
  /** Opens a capture's file (a picture, a recording's HAR, a video) in its app. */
  'browser.openCapture': command({
    host: 'main',
    title: 'Open capture',
    input: z.object({ id: z.string() }),
  }),
  /**
   * The user's turn in the tab (a payment, a check the agent mustn't do):
   * the extension's popup and a toast say `message`; it waits until the
   * page moves on, the user says Done, or `timeoutSeconds` (600) pass.
   */
  'browser.waitForUser': command({
    host: 'main',
    title: 'Wait for me in a browser tab',
    input: z.object({
      tab,
      message: z.string(),
      /** Clamped by the handler. */
      timeoutSeconds: z.number().optional(),
    }),
    output: typed<{
      tab: string;
      url: string;
      tools: PageTool[];
      /** What ended the wait. */
      ended: 'page changed' | 'done' | 'timed out';
    }>(),
  }),
  /** Copies a capture's picture to the clipboard. */
  'browser.copyCapture': command({
    host: 'main',
    title: 'Copy screenshot',
    input: z.object({ id: z.string() }),
  }),
  /** Shows a capture's file in Finder (Explorer, the file manager). */
  'browser.revealCapture': command({
    host: 'main',
    title: 'Show screenshot file',
    input: z.object({ id: z.string() }),
  }),

  // The Captures page (docs/plans/browser-bridge.md › Captures).
  /** Opens the selected capture in its app (`browser.openCapture`). */
  'captures.openSelected': command({
    host: 'window',
    title: 'Open capture',
    palette: { appliesTo: 'capture', single: true, keywords: 'play view' },
    input: noInput,
  }),
  /** Shows the selected capture's file in Finder (`browser.revealCapture`). */
  'captures.revealSelected': command({
    host: 'window',
    title: 'Show capture file',
    palette: { appliesTo: 'capture', single: true, keywords: 'file folder' },
    input: noInput,
  }),
  /** Copies the selected screenshot (`browser.copyCapture`). */
  'captures.copySelected': command({
    keys: 'Mod+C',
    host: 'window',
    title: 'Copy screenshot',
    palette: { appliesTo: 'capture', single: true, keywords: 'clipboard' },
    input: noInput,
  }),
  /** Deletes the selected captures (mutation `captureDelete`, undoable). */
  'captures.deleteSelected': command({
    keys: 'Mod+Backspace',
    host: 'window',
    title: 'Delete capture',
    palette: { appliesTo: 'capture', keywords: 'remove trash' },
    input: noInput,
  }),
  /** Opens the captures folder in Finder (Explorer, the file manager). */
  'captures.showFolder': command({
    host: 'main',
    title: 'Show captures folder',
    palette: {
      section: 'app',
      keywords: 'screenshots videos har finder files',
    },
    input: noInput,
  }),
  /** Picks an issue to attach the selected capture to (`captures.attach`). */
  'captures.attachSelected': command({
    host: 'window',
    title: 'Attach to issue…',
    palette: {
      appliesTo: 'capture',
      single: true,
      keywords: 'jira upload evidence file add',
    },
    input: noInput,
  }),
};

// Captures (local files, undoable; docs/plans/browser-bridge.md › Captures).
export const CAPTURE_MUTATIONS = {
  /** Sets captures aside; undo brings them back; the Trash has them once Relay quits. */
  captureDelete: mutation({
    access: windowOnly('local', 'records'),
    input: z.object({ ids: z.array(z.string()) }),
    touches: [topics.captures()],
  }),
};

export const CAPTURE_QUERIES = {
  /**
   * What the browser bridge captured (docs/plans/browser-bridge.md ›
   * Captures): screenshots, network recordings and videos, newest first.
   * The app's, whichever account shows.
   */
  captures: query({
    access: 'records',
    input: noInput,
    output: typed<Capture[]>(),
    reads: ['captures'],
    topic: () => topics.captures(),
  }),
};

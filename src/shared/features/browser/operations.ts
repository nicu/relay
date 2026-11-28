// The browser bridge (docs/plans/browser-bridge.md): pages open in Chrome,
// through Relay's extension, on the sites it's on for. What a page's tool
// takes and what an act does are the page's and the extension's to check.

import { z } from 'zod';
import { command, noInput, typed } from '../../operations';
import type {
  BrowserTab,
  PageAct,
  PageSnapshot,
  PageTool,
} from '../../browser';

/** Relay's id for a tab (`tabRef`). */
const tab = z.string();

/** Where a tab is, and its page's tools then. */
type Landed = { tab: string; url: string; tools: PageTool[]; note?: string };

export const BROWSER_COMMANDS = {
  /**
   * The tabs on sites the extension is on for, each with its tools when
   * last read; with none, `note` says why (no browser connected, or no site
   * turned on).
   */
  'browser.tabs': command({
    host: 'main',
    title: 'List browser tabs',
    input: noInput,
    output: typed<{ browsers: number; tabs: BrowserTab[]; note?: string }>(),
  }),
  /** A tab's WebMCP tools, read now. */
  'browser.pageTools': command({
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
    host: 'main',
    title: 'Open a page in the browser',
    // Checked as every link that leaves the app is (`checkWebLink`).
    input: z.object({ url: z.string(), tab: tab.optional() }),
    output: typed<Landed>(),
  }),
  /** The tab's page as an outline of its accessibility tree, each element with its ref. */
  'browser.snapshot': command({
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
    host: 'main',
    title: 'Stop assistants acting on a site',
    input: z.object({ host: z.string() }),
  }),
  /** Goes back a page in the tab; that page's tools. */
  'browser.back': command({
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
    host: 'main',
    title: 'Attach capture to issue',
    input: z.object({ id: z.string(), key: z.string() }),
    output: typed<{ key: string; attached: string[] }>(),
  }),
};

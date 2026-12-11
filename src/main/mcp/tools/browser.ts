// Browser tools (docs/plans/browser-bridge.md): pages open in the user's
// Chrome, on the sites Relay's extension is on for, and the tools those pages
// expose with WebMCP. They run the `browser.*` commands; the extension decides
// which sites they reach. Acting in a tab (opening, clicking, recording) is
// the `browser` effect, asked once per site; calling a page's own tool acts
// on that site for real, asked every time. Only a client set to read-write
// gets either.

import { readFile } from 'node:fs/promises';
import { z, type ZodRawShape } from 'zod';
import { siteOf, type PageAct } from '../../../shared/browser';
import { KEY_NAMES } from '../../../shared/page-snapshot';
import { MIME_TYPES, pictureSize } from '../../browser/captures';
import { DEFAULT_NOISE, NOISE } from '../../../shared/har';
import type { McpCaller, McpToolDef } from '../types';
import { BROWSER_COMMANDS } from '../../../shared/features/browser/operations';
import {
  fail,
  fieldsOf,
  issueKey,
  ok,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

/** The longest side a picture sent to a client may have (Claude's limit). */
const MAX_IMAGE_SIDE = 8000;

/**
 * What the user is asked to do in the browser, under who asks: any client
 * that may read can ask, so its words never pass for Relay's.
 */
export function waitMessage(caller: McpCaller, message: string) {
  const who = caller.assistant
    ? 'Relay’s Assistant'
    : `${caller.client.label} (an MCP app)`;
  return `${who} asks: ${message}`;
}

/** Said when a client that can't write asks to keep a recording's secrets. */
const UNREDACTED_READ_ONLY =
  'redact: false keeps secrets on disk, which needs write access: an MCP client in read-write mode, or the Assistant allowed to make changes. Stop the recording without it and its secrets are redacted.';

/**
 * The site a tab's page is on (`siteOf`), for asking once per site; null
 * when the tab isn't known (the call then says so itself).
 */
async function siteOfTab(deps: McpToolDeps, tab: string) {
  const listed = await deps.commands.run('browser.tabs', undefined, null);
  const url = listed?.tabs.find((t) => t.id === tab)?.url;
  return url ? siteOf(url) : null;
}

/** Said on a tool that acts in the browser: the first step on a site may wait. */
const ASKS_PER_SITE =
  'On a site the user hasn\'t let AI assistants act on yet, the first call waits for their OK (`status: "pending"`, see get_request); after that, calls there run at once.';

const tab = z
  .string()
  .min(1)
  .describe('A tab’s id, as browser_tabs lists it (like c1.42).');

export function browserTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'browser_tabs',
      calls: ['browser.tabs'],
      description:
        "The tabs open in the user's browser on sites Relay's extension is turned on for, the active ones first: each tab's id, URL, title and the WebMCP tools its page exposed when last read (name, description, input schema). Start here to find the page to act on; no tabs means no browser is connected or no site is turned on.",
      input: {},
      run: async () =>
        ok(await deps.commands.run('browser.tabs', undefined, null)),
    }),
    tool({
      name: 'browser_page_tools',
      calls: ['browser.pageTools'],
      description:
        "A tab's WebMCP tools, read from the page now: each tool's name, description, input schema and annotations. The tools change as the page does (each step of a flow can offer different ones).",
      input: fieldsOf(BROWSER_COMMANDS['browser.pageTools'], { tab }),
      run: async ({ tab }) =>
        ok(await deps.commands.run('browser.pageTools', { tab }, null)),
    }),
    tool({
      name: 'browser_open',
      calls: ['browser.open'],
      description: `Opens a URL in the user's browser: in \`tab\`, or without one in a new tab. Only on sites turned on in Relay's extension (it refuses others). Waits for the page and returns its WebMCP tools, so you can go on from there. Use it to start a flow (the site's home or search page) or reach a page no tool leads to. ${ASKS_PER_SITE}`,
      input: fieldsOf(BROWSER_COMMANDS['browser.open'], {
        url: z.string().url().describe('An http or https URL.'),
        tab: tab
          .optional()
          .describe('The tab to open it in (browser_tabs); default a new one.'),
      }),
      run: ({ url, tab }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'browser_open',
          args: { url, tab },
          call: {
            command: 'browser.open',
            params: { url, ...(tab ? { tab } : {}) },
          },
          summary: `Open ${url}`,
          site: siteOf(url),
        }),
    }),
    tool({
      name: 'browser_back',
      calls: ['browser.back'],
      description: `Goes back a page in a tab, as the browser's Back does, and returns that page's WebMCP tools. ${ASKS_PER_SITE}`,
      input: fieldsOf(BROWSER_COMMANDS['browser.back'], { tab }),
      run: async ({ tab }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'browser_back',
          args: { tab },
          call: { command: 'browser.back', params: { tab } },
          summary: `Go back in tab ${tab}`,
          site: await siteOfTab(deps, tab),
        }),
    }),
    tool({
      name: 'browser_wait_for_user',
      effect: 'read',
      description:
        "Hands a step to the user, in their browser: a payment, a 3-D Secure check, a captcha, a sign-in, anything you mustn't or can't do. The extension's popup and Relay show `message` (say exactly what to do), and this waits until the page moves on (another URL or other tools), the user presses Done, or `timeoutSeconds` pass (600 by default, at most 1800). Returns the page's tools then and what ended the wait; on `timed out`, ask the user before going on.",
      input: fieldsOf(BROWSER_COMMANDS['browser.waitForUser'], {
        tab,
        message: z
          .string()
          .min(1)
          .describe(
            'What the user should do: “Pay with the test card, then press Pay.”',
          ),
        timeoutSeconds: z
          .number()
          .int()
          .min(10)
          .max(1800)
          .optional()
          .describe('How long to wait, in seconds (600 by default).'),
      }),
      // A read tool anyone may call: the user sees who asks, not its words alone.
      run: async ({ tab, message, timeoutSeconds }, caller) =>
        ok(
          await deps.commands.run(
            'browser.waitForUser',
            {
              tab,
              message: waitMessage(caller, message),
              ...(timeoutSeconds ? { timeoutSeconds } : {}),
            },
            null,
          ),
        ),
    }),
    tool({
      name: 'browser_page_call',
      calls: ['browser.pageCall'],
      description:
        "Runs one of a page's WebMCP tools with `input` (an object fitting its input schema), as the site's own code does it. Returns the tool's result (text, or null when it navigated to another page), the tab's URL after, and the page's tools then, so the next step's tools are there without asking. It acts on the site for real, so it may wait for the user's approval (`status: \"pending\"`, see get_request).",
      input: fieldsOf(BROWSER_COMMANDS['browser.pageCall'], {
        tab,
        tool: z.string().min(1).describe('The tool’s name.'),
        input: 'The tool’s input, fitting its input schema.',
      }),
      run: ({ tab, tool, input }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'browser_page_call',
          args: { tab, tool, input },
          call: {
            command: 'browser.pageCall',
            params: { tab, tool, ...(input ? { input } : {}) },
          },
          summary: `Run “${tool}” on the page in tab ${tab}`,
        }),
    }),
    tool({
      name: 'browser_snapshot',
      calls: ['browser.snapshot'],
      description:
        'Reads a tab\'s page as an outline of its accessibility tree: a line per element that means something (`- button "Book" [ref=12]`, its value and states), indented by depth, each with the ref browser_click, browser_type and the rest act on. Read it before acting, and again after (each act returns it too). For a page without WebMCP tools, or one whose tools don\'t do the step.',
      input: fieldsOf(BROWSER_COMMANDS['browser.snapshot'], { tab }),
      run: async ({ tab }) =>
        ok(await deps.commands.run('browser.snapshot', { tab }, null)),
    }),
    ...actTools(deps),
    tool({
      name: 'attach_capture',
      calls: ['captures.attach'],
      description:
        "Attaches a capture (a screenshot, a recording's HAR and console, a video: the `capture` id browser_screenshot, browser_record_stop and browser_video_stop return) to an issue as files, through Relay's outbox, as evidence for a bug. A recording that kept its secrets (redact: false) is refused. It changes Jira, so it may wait for the user's approval (`status: \"pending\"`, see get_request).",
      input: {
        // Its id, as the command calls it.
        capture: z.string().min(1).describe('The capture’s id.'),
        ...fieldsOf(BROWSER_COMMANDS['captures.attach'], { key: issueKey }),
      },
      run: ({ capture, key }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'attach_capture',
          args: { capture, key },
          call: { command: 'captures.attach', params: { id: capture, key } },
          summary: `Attach capture ${capture} to ${key}`,
        }),
    }),
    tool({
      name: 'browser_wait_for_tools',
      effect: 'read',
      description:
        "Waits until a tab's page exposes WebMCP tools (other than those named in `except`, the ones it had), up to `timeoutSeconds` (10 by default, at most 60): for a page still loading or changing step on its own. Returns its tools then, and whether it timed out.",
      input: {
        ...fieldsOf(BROWSER_COMMANDS['browser.waitForTools'], {
          tab,
          except: 'Tool names to wait past: the tools before the change.',
        }),
        // In seconds, as milliseconds for the command.
        timeoutSeconds: z
          .number()
          .min(0.1)
          .max(60)
          .optional()
          .describe('How long to wait, in seconds (10 by default).'),
        ...fieldsOf(BROWSER_COMMANDS['browser.waitForTools'], {
          timeoutMs: z
            .number()
            .int()
            .min(100)
            .max(60_000)
            .optional()
            .describe(
              'Old name: the wait in milliseconds. Use timeoutSeconds.',
            ),
        }),
      },
      run: async ({ tab, except, timeoutSeconds, timeoutMs: oldMs }) => {
        const timeoutMs = timeoutSeconds
          ? Math.round(timeoutSeconds * 1000)
          : oldMs;
        return ok(
          await deps.commands.run(
            'browser.waitForTools',
            {
              tab,
              ...(except ? { except } : {}),
              ...(timeoutMs ? { timeoutMs } : {}),
            },
            null,
          ),
        );
      },
    }),
    tool({
      name: 'browser_screenshot',
      effect: 'read',
      description:
        "A picture of a tab: what it shows (its viewport) by default, the whole page with `fullPage`, or one element by CSS `selector` or by `text` (the smallest element showing those words). To check what a page looks like after a step, or to show a part of it. Relay keeps it in its captures folder (`path`, on the user's computer). The tab must be the one shown in its window.",
      input: fieldsOf(BROWSER_COMMANDS['browser.screenshot'], {
        tab,
        fullPage: 'The whole page, top to bottom, not only what shows.',
        selector: z
          .string()
          .min(1)
          .optional()
          .describe('One element, by CSS selector (#booking-summary).'),
        text: z
          .string()
          .min(1)
          .optional()
          .describe(
            'One element, by words it shows: the smallest element showing them.',
          ),
        format: z
          .enum(['png', 'jpeg', 'webp'])
          .optional()
          .describe(
            'png is lossless and large; jpeg and webp are smaller. By default a whole page is webp, anything else png.',
          ),
        quality: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('For jpeg and webp: 1–100, 85 by default.'),
      }),
      run: async (
        { tab, fullPage, selector, text, format, quality },
        caller,
      ) => {
        const shot = await deps.commands.run(
          'browser.screenshot',
          {
            tab,
            by: caller.client.label,
            ...(fullPage ? { fullPage } : {}),
            ...(selector ? { selector } : {}),
            ...(text ? { text } : {}),
            ...(format ? { format } : {}),
            ...(quality ? { quality } : {}),
          },
          null,
        );
        if (!shot) return ok({ tab, shot: false });
        const bytes = await readFile(shot.path);
        const size = pictureSize(bytes);
        const data = {
          tab,
          capture: shot.capture.id,
          path: shot.path,
          area: shot.capture.area,
          format: shot.capture.format,
          kilobytes: Math.round(bytes.length / 1024),
          ...(size ? { width: size.width, height: size.height } : {}),
        };
        // Clients refuse pictures past this on a side: the file only.
        if (size && Math.max(size.width, size.height) > MAX_IMAGE_SIDE)
          return ok({
            ...data,
            tooLarge: `Too large to send here (over ${MAX_IMAGE_SIDE}px a side): open it from its path.`,
          });
        return {
          ok: true,
          data,
          images: [
            {
              mimeType: MIME_TYPES[shot.capture.format],
              data: bytes.toString('base64'),
            },
          ],
        };
      },
    }),
    tool({
      name: 'browser_record_start',
      calls: ['browser.recordStart'],
      description: `Starts recording a tab's network (every request and response) and console (messages, uncaught exceptions, Chrome's own errors) until browser_record_stop. Use it to reproduce a bug: start, walk the steps with the page's tools, stop. \`bodies\` keeps text responses' bodies (JSON, HTML), up to 512 KB each. Chrome shows its debugging bar meanwhile. ${ASKS_PER_SITE}`,
      input: fieldsOf(BROWSER_COMMANDS['browser.recordStart'], {
        tab,
        bodies: 'Keep text responses’ bodies (JSON, HTML, XML).',
      }),
      run: async ({ tab, bodies }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'browser_record_start',
          args: { tab, bodies },
          call: {
            command: 'browser.recordStart',
            params: { tab, ...(bodies ? { bodies } : {}) },
          },
          summary: `Record tab ${tab}'s network and console`,
          site: await siteOfTab(deps, tab),
        }),
    }),
    tool({
      name: 'browser_record_stop',
      effect: 'read',
      description:
        "Stops recording a tab and keeps a HAR of its network and its console in Relay's captures folder (`path`, `consolePath`, on the user's computer). By default the HAR leaves out analytics and trackers, images, fonts, media, CORS preflights, data/blob URLs and extensions' requests, and redacts secrets (auth and cookie headers, token-like query parameters and JSON fields). Returns what went wrong in short: failed requests (errors, 4xx, 5xx), the slowest, console errors, and what was left out.",
      input: {
        ...fieldsOf(BROWSER_COMMANDS['browser.recordStop'], { tab }),
        // Kinds of noise, made into the command's `drop`.
        keep: z
          .array(z.enum(NOISE))
          .optional()
          .describe('Kinds of noise to keep after all (images, scripts…).'),
        drop: z
          .array(z.enum(NOISE))
          .optional()
          .describe('More kinds to leave out (scripts, stylesheets).'),
        ...fieldsOf(BROWSER_COMMANDS['browser.recordStop'], {
          exclude: z
            .array(z.string().min(1))
            .optional()
            .describe(
              'URLs to leave out: a part of the URL (/health), or a regular expression between slashes (/\\/v1\\/ping/).',
            ),
          only: z
            .array(z.string().min(1))
            .optional()
            .describe('Only these hosts and their subdomains (api.acme.com).'),
          redact:
            'false keeps secrets in the HAR file (only for a client that may write). Redacted by default; what this returns is always redacted.',
          redactNames: z
            .array(z.string().min(1))
            .optional()
            .describe('More header, query or field names to redact.'),
        }),
      },
      run: async ({ tab, keep, drop, ...options }, caller) => {
        // Secrets kept on disk are a write (the Assistant at read access
        // and read-only clients can't ask for them).
        if (options.redact === false && caller.level !== 'read-write')
          return fail(UNREDACTED_READ_ONLY);
        const dropped = [...DEFAULT_NOISE, ...(drop ?? [])].filter(
          (kind) => !keep?.includes(kind),
        );
        const stopped = await deps.commands.run(
          'browser.recordStop',
          {
            tab,
            drop: [...new Set(dropped)],
            ...options,
            by: caller.client.label,
          },
          null,
        );
        if (!stopped) return ok({ tab, recorded: false });
        return ok({
          tab,
          capture: stopped.capture.id,
          captureKind: 'recording',
          path: stopped.path,
          consolePath: stopped.consolePath,
          ...stopped.summary,
        });
      },
    }),
    tool({
      name: 'browser_video_start',
      calls: ['browser.videoStart'],
      description: `Starts a video of what a tab shows, until browser_video_stop (or the user stops it in the extension, or 10 minutes pass): to record a walkthrough or a bug as it happens, whoever acts on the page (you through its tools, a script, the user). Up to \`maxWidth\` × \`maxHeight\` (1280 by default) at \`fps\` (30). Chrome shows its debugging bar meanwhile; only a tab on screen paints frames. ${ASKS_PER_SITE}`,
      input: fieldsOf(BROWSER_COMMANDS['browser.videoStart'], {
        tab,
        maxWidth: z
          .number()
          .int()
          .min(320)
          .max(3840)
          .optional()
          .describe('Widest frame, in pixels (1280 by default).'),
        maxHeight: z
          .number()
          .int()
          .min(240)
          .max(3840)
          .optional()
          .describe('Tallest frame, in pixels (1280 by default).'),
        fps: z
          .number()
          .int()
          .min(1)
          .max(60)
          .optional()
          .describe('Frames per second (30 by default).'),
      }),
      run: async ({ tab, maxWidth, maxHeight, fps }, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'browser_video_start',
          args: { tab, maxWidth, maxHeight, fps },
          call: {
            command: 'browser.videoStart',
            params: {
              tab,
              ...(maxWidth ? { maxWidth } : {}),
              ...(maxHeight ? { maxHeight } : {}),
              ...(fps ? { fps } : {}),
            },
          },
          summary: `Record a video of tab ${tab}`,
          site: await siteOfTab(deps, tab),
        }),
    }),
    tool({
      name: 'browser_video_stop',
      effect: 'read',
      description:
        "Stops a tab's video and keeps it in Relay's captures folder as MP4 (`path`, on the user's computer): its length, size in pixels and in megabytes.",
      input: fieldsOf(BROWSER_COMMANDS['browser.videoStop'], { tab }),
      run: async ({ tab }, caller) => {
        const stopped = await deps.commands.run(
          'browser.videoStop',
          { tab, by: caller.client.label },
          null,
        );
        if (!stopped) return ok({ tab, recorded: false });
        const { capture } = stopped;
        return ok({
          tab,
          capture: capture.id,
          captureKind: 'video',
          path: stopped.path,
          format: capture.format,
          seconds: capture.seconds,
          width: capture.width,
          height: capture.height,
          megabytes: Math.round((capture.size / (1024 * 1024)) * 10) / 10,
          ...(capture.ended ? { ended: capture.ended } : {}),
        });
      },
    }),
  ];
}

/**
 * Trusted input on a page (docs/plans/browser-bridge.md › Interaction):
 * the browser sends it as the user's own, on a site the extension is on for.
 * Each acts for real, so it may wait for the user's approval like any change.
 */
function actTools(deps: McpToolDeps): McpToolDef[] {
  const ref = z
    .number()
    .int()
    .describe('The element’s ref, from browser_snapshot (`[ref=12]`).');
  const act = (
    name: string,
    description: string,
    input: ZodRawShape,
    of: (args: Record<string, unknown>) => PageAct,
    says: (args: Record<string, unknown>) => string,
  ) =>
    tool({
      name,
      calls: ['browser.act'],
      description: `${description} Returns the page's snapshot after. ${ASKS_PER_SITE}`,
      input: {
        ...fieldsOf(BROWSER_COMMANDS['browser.act'], { tab }),
        ...input,
      },
      run: async (args, caller) =>
        writeOrAsk(deps, caller, {
          tool: name,
          args,
          call: {
            command: 'browser.act',
            params: { tab: String(args.tab), act: of(args) },
          },
          summary: `${says(args)} in tab ${String(args.tab)}`,
          site: await siteOfTab(deps, String(args.tab)),
        }),
    });
  return [
    act(
      'browser_click',
      'Clicks an element of the page, as the user does.',
      { ref },
      (a) => ({ do: 'click', ref: Number(a.ref) }),
      (a) => `Click [ref=${String(a.ref)}]`,
    ),
    act(
      'browser_type',
      'Types text into a field (clicked and focused first), as the user does; `submit` presses Enter after.',
      {
        ref,
        text: z.string().describe('What to type.'),
        submit: z.boolean().optional().describe('Press Enter after.'),
      },
      (a) => ({
        do: 'type',
        ref: Number(a.ref),
        text: String(a.text),
        ...(a.submit ? { submit: true } : {}),
      }),
      (a) => `Type “${String(a.text)}” into [ref=${String(a.ref)}]`,
    ),
    act(
      'browser_press_key',
      `Presses a key on the page (where focus is): ${KEY_NAMES.join(', ')}, or one character.`,
      { key: z.string().min(1).describe('The key: Enter, Tab, ArrowDown, a…') },
      (a) => ({ do: 'key', key: String(a.key) }),
      (a) => `Press ${String(a.key)}`,
    ),
    act(
      'browser_scroll',
      'Scrolls the page (or the element `ref`) down by `down` pixels; negative scrolls up.',
      {
        down: z.number().describe('Pixels down; negative is up.'),
        ref: ref.optional(),
      },
      (a) => ({
        do: 'scroll',
        down: Number(a.down),
        ...(a.ref === undefined ? {} : { ref: Number(a.ref) }),
      }),
      (a) => `Scroll ${String(a.down)}px`,
    ),
    act(
      'browser_hover',
      'Moves the pointer over an element (a menu that opens on hover).',
      { ref },
      (a) => ({ do: 'hover', ref: Number(a.ref) }),
      (a) => `Hover [ref=${String(a.ref)}]`,
    ),
  ];
}

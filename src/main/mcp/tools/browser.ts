// Browser tools (docs/plans/browser-bridge.md): pages open in the user's
// Chrome, on the sites Relay's extension is on for, and the tools those pages
// expose with WebMCP. They run the `browser.*` commands; the extension decides
// which sites they reach. Calling a page's tool acts on that site, so it's a
// write tool: only a client set to read-write gets it.

import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { MIME_TYPES, pictureSize } from '../../browser/captures';
import { DEFAULT_NOISE, NOISE } from '../../../shared/har';
import type { McpToolDef } from '../types';
import { fail, ok, tool, writeOrAsk, type McpToolDeps } from './shared';

/** The longest side a picture sent to a client may have (Claude's limit). */
const MAX_IMAGE_SIDE = 8000;

/** Said when a client that can't write asks to keep a recording's secrets. */
const UNREDACTED_READ_ONLY =
  'redact: false keeps secrets on disk, which needs write access: an MCP client in read-write mode, or the Assistant allowed to make changes. Stop the recording without it and its secrets are redacted.';

const tab = z
  .string()
  .min(1)
  .describe('A tab’s id, as browser_tabs lists it (like c1.42).');

export function browserTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'browser_tabs',
      description:
        "The tabs open in the user's browser on sites Relay's extension is turned on for, the active ones first: each tab's id, URL, title and the WebMCP tools its page exposed when last read (name, description, input schema). Start here to find the page to act on; no tabs means no browser is connected or no site is turned on.",
      input: {},
      run: async () =>
        ok(await deps.commands.run('browser.tabs', undefined, null)),
    }),
    tool({
      name: 'browser_page_tools',
      description:
        "A tab's WebMCP tools, read from the page now: each tool's name, description, input schema and annotations. The tools change as the page does (each step of a flow can offer different ones).",
      input: { tab },
      run: async ({ tab }) =>
        ok(await deps.commands.run('browser.pageTools', { tab }, null)),
    }),
    tool({
      name: 'browser_open',
      description:
        "Opens a URL in the user's browser: in `tab`, or without one in a new tab. Only on sites turned on in Relay's extension (it refuses others). Waits for the page and returns its WebMCP tools, so you can go on from there. Use it to start a flow (the site's home or search page) or reach a page no tool leads to.",
      input: {
        url: z.string().url().describe('An http or https URL.'),
        tab: tab
          .optional()
          .describe('The tab to open it in (browser_tabs); default a new one.'),
      },
      run: async ({ url, tab }) =>
        ok(
          await deps.commands.run(
            'browser.open',
            { url, ...(tab ? { tab } : {}) },
            null,
          ),
        ),
    }),
    tool({
      name: 'browser_back',
      description:
        "Goes back a page in a tab, as the browser's Back does, and returns that page's WebMCP tools.",
      input: { tab },
      run: async ({ tab }) =>
        ok(await deps.commands.run('browser.back', { tab }, null)),
    }),
    tool({
      name: 'browser_wait_for_user',
      description:
        "Hands a step to the user, in their browser: a payment, a 3-D Secure check, a captcha, a sign-in, anything you mustn't or can't do. The extension's popup and Relay show `message` (say exactly what to do), and this waits until the page moves on (another URL or other tools), the user presses Done, or `timeoutSeconds` pass (600 by default, at most 1800). Returns the page's tools then and what ended the wait; on `timed out`, ask the user before going on.",
      input: {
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
      },
      run: async ({ tab, message, timeoutSeconds }) =>
        ok(
          await deps.commands.run(
            'browser.waitForUser',
            { tab, message, ...(timeoutSeconds ? { timeoutSeconds } : {}) },
            null,
          ),
        ),
    }),
    tool({
      name: 'browser_page_call',
      description:
        "Runs one of a page's WebMCP tools with `input` (an object fitting its input schema), as the site's own code does it. Returns the tool's result (text, or null when it navigated to another page), the tab's URL after, and the page's tools then, so the next step's tools are there without asking. It acts on the site for real, so it may wait for the user's approval (`status: \"pending\"`, see get_request).",
      input: {
        tab,
        tool: z.string().min(1).describe('The tool’s name.'),
        input: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('The tool’s input, fitting its input schema.'),
      },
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
      name: 'browser_wait_for_tools',
      description:
        "Waits until a tab's page exposes WebMCP tools (other than those named in `except`, the ones it had), up to `timeoutSeconds` (10 by default, at most 60): for a page still loading or changing step on its own. Returns its tools then, and whether it timed out.",
      input: {
        tab,
        except: z
          .array(z.string())
          .optional()
          .describe('Tool names to wait past: the tools before the change.'),
        timeoutSeconds: z
          .number()
          .min(0.1)
          .max(60)
          .optional()
          .describe('How long to wait, in seconds (10 by default).'),
        timeoutMs: z
          .number()
          .int()
          .min(100)
          .max(60_000)
          .optional()
          .describe('Old name: the wait in milliseconds. Use timeoutSeconds.'),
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
      description:
        "A picture of a tab: what it shows (its viewport) by default, the whole page with `fullPage`, or one element by CSS `selector` or by `text` (the smallest element showing those words). To check what a page looks like after a step, or to show a part of it. Relay keeps it in its captures folder (`path`, on the user's computer). The tab must be the one shown in its window.",
      input: {
        tab,
        fullPage: z
          .boolean()
          .optional()
          .describe('The whole page, top to bottom, not only what shows.'),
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
      },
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
      description:
        "Starts recording a tab's network (every request and response) and console (messages, uncaught exceptions, Chrome's own errors) until browser_record_stop. Use it to reproduce a bug: start, walk the steps with the page's tools, stop. `bodies` keeps text responses' bodies (JSON, HTML), up to 512 KB each. Chrome shows its debugging bar meanwhile.",
      input: {
        tab,
        bodies: z
          .boolean()
          .optional()
          .describe('Keep text responses’ bodies (JSON, HTML, XML).'),
      },
      run: async ({ tab, bodies }) =>
        ok(
          await deps.commands.run(
            'browser.recordStart',
            { tab, ...(bodies ? { bodies } : {}) },
            null,
          ),
        ),
    }),
    tool({
      name: 'browser_record_stop',
      description:
        "Stops recording a tab and keeps a HAR of its network and its console in Relay's captures folder (`path`, `consolePath`, on the user's computer). By default the HAR leaves out analytics and trackers, images, fonts, media, CORS preflights, data/blob URLs and extensions' requests, and redacts secrets (auth and cookie headers, token-like query parameters and JSON fields). Returns what went wrong in short: failed requests (errors, 4xx, 5xx), the slowest, console errors, and what was left out.",
      input: {
        tab,
        keep: z
          .array(z.enum(NOISE))
          .optional()
          .describe('Kinds of noise to keep after all (images, scripts…).'),
        drop: z
          .array(z.enum(NOISE))
          .optional()
          .describe('More kinds to leave out (scripts, stylesheets).'),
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
        redact: z
          .boolean()
          .optional()
          .describe(
            'false keeps secrets in the HAR file (only for a client that may write). Redacted by default; what this returns is always redacted.',
          ),
        redactNames: z
          .array(z.string().min(1))
          .optional()
          .describe('More header, query or field names to redact.'),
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
      description:
        'Starts a video of what a tab shows, until browser_video_stop (or the user stops it in the extension, or 10 minutes pass): to record a walkthrough or a bug as it happens, whoever acts on the page (you through its tools, a script, the user). Up to `maxWidth` × `maxHeight` (1280 by default) at `fps` (30). Chrome shows its debugging bar meanwhile; only a tab on screen paints frames.',
      input: {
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
      },
      run: async ({ tab, maxWidth, maxHeight, fps }) =>
        ok(
          await deps.commands.run(
            'browser.videoStart',
            {
              tab,
              ...(maxWidth ? { maxWidth } : {}),
              ...(maxHeight ? { maxHeight } : {}),
              ...(fps ? { fps } : {}),
            },
            null,
          ),
        ),
    }),
    tool({
      name: 'browser_video_stop',
      description:
        "Stops a tab's video and keeps it in Relay's captures folder as MP4 (`path`, on the user's computer): its length, size in pixels and in megabytes.",
      input: { tab },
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

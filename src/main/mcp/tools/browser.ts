// Browser tools (docs/plans/browser-bridge.md): pages open in the user's
// Chrome, on the sites Relay's extension is on for, and the tools those pages
// expose with WebMCP. They run the `browser.*` commands; the extension decides
// which sites they reach. Calling a page's tool acts on that site, so it's a
// write tool: only a client set to read-write gets it.

import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { MIME_TYPES, pictureSize } from '../../browser/captures';
import type { McpToolDef } from '../types';
import { ok, tool, type McpToolDeps } from './shared';

/** The longest side a picture sent to a client may have (Claude's limit). */
const MAX_IMAGE_SIDE = 8000;

const tab = z
  .string()
  .min(1)
  .describe('A tab’s id, as browser_tabs lists it (like c1.42).');

export function browserTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'browser_tabs',
      mode: 'read',
      description:
        "The tabs open in the user's browser on sites Relay's extension is turned on for, the active ones first: each tab's id, URL, title and the WebMCP tools its page exposed when last read (name, description, input schema). Start here to find the page to act on; no tabs means no browser is connected or no site is turned on.",
      input: {},
      run: async () =>
        ok(await deps.commands.run('browser.tabs', undefined, null)),
    }),
    tool({
      name: 'browser_page_tools',
      mode: 'read',
      description:
        "A tab's WebMCP tools, read from the page now: each tool's name, description, input schema and annotations. The tools change as the page does (each step of a flow can offer different ones).",
      input: { tab },
      run: async ({ tab }) =>
        ok(await deps.commands.run('browser.pageTools', { tab }, null)),
    }),
    tool({
      name: 'browser_page_call',
      mode: 'write',
      description:
        "Runs one of a page's WebMCP tools with `input` (an object fitting its input schema), as the site's own code does it. Returns the tool's result (text, or null when it navigated to another page), the tab's URL after, and the page's tools then, so the next step's tools are there without asking. It acts on the site for real.",
      input: {
        tab,
        tool: z.string().min(1).describe('The tool’s name.'),
        input: z
          .record(z.string(), z.unknown())
          .optional()
          .describe('The tool’s input, fitting its input schema.'),
      },
      run: async ({ tab, tool, input }) =>
        ok(
          await deps.commands.run(
            'browser.pageCall',
            { tab, tool, ...(input ? { input } : {}) },
            null,
          ),
        ),
    }),
    tool({
      name: 'browser_wait_for_tools',
      mode: 'read',
      description:
        "Waits until a tab's page exposes WebMCP tools (other than those named in `except`, the ones it had), up to `timeoutMs` (10 seconds by default, at most 60): for a page still loading or changing step on its own. Returns its tools then, and whether it timed out.",
      input: {
        tab,
        except: z
          .array(z.string())
          .optional()
          .describe('Tool names to wait past: the tools before the change.'),
        timeoutMs: z.number().int().min(100).max(60_000).optional(),
      },
      run: async ({ tab, except, timeoutMs }) =>
        ok(
          await deps.commands.run(
            'browser.waitForTools',
            {
              tab,
              ...(except ? { except } : {}),
              ...(timeoutMs ? { timeoutMs } : {}),
            },
            null,
          ),
        ),
    }),
    tool({
      name: 'browser_screenshot',
      mode: 'read',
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
      run: async ({ tab, fullPage, selector, text, format, quality }) => {
        const shot = await deps.commands.run(
          'browser.screenshot',
          {
            tab,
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
          ...(shot.capture.cut
            ? {
                cut: 'The page is taller than a picture can be: this is its top.',
              }
            : {}),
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
  ];
}

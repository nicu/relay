// What runs in the page's own world (chrome.scripting, world MAIN): the
// page's WebMCP tools through what Chrome provides, `document.modelContext`
// (Chrome 155+), nothing added to the page. Each function is serialized into
// the page, so it holds everything it uses: no imports, no outer names.

import type { PageTool } from '../../src/shared/browser';

/** A page answer: what was asked, or why not. */
export type PageAnswer<T> = ({ ok: true } & T) | { ok: false; error: string };

/** The page's tools, as plain data. */
export async function readPageTools(): Promise<
  PageAnswer<{ tools: PageTool[] }>
> {
  const context = (
    document as unknown as {
      modelContext?: { getTools?: () => Promise<Record<string, unknown>[]> };
    }
  ).modelContext;
  if (!context?.getTools)
    return {
      ok: false,
      error:
        'This page has no WebMCP (document.modelContext): it needs Chrome 155 or later with WebMCP on (its origin trial, or chrome://flags/#enable-webmcp-testing), on an https or localhost page.',
    };
  const tools = await context.getTools();
  const plain = (value: unknown) => {
    if (typeof value === 'string') {
      // Before Chrome 155 the schema came as JSON text.
      try {
        return JSON.parse(value) as unknown;
      } catch {
        return value;
      }
    }
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  };
  return {
    ok: true,
    tools: tools.map((tool) => ({
      name: String(tool.name),
      ...(tool.title ? { title: String(tool.title) } : {}),
      description: String(tool.description ?? ''),
      inputSchema: plain(tool.inputSchema),
      ...(tool.annotations
        ? { annotations: plain(tool.annotations) as Record<string, unknown> }
        : {}),
    })),
  };
}

/** Runs the page's tool `name` with `input`: its result as text, null when it navigated. */
export async function runPageTool(
  name: string,
  input: Record<string, unknown>,
): Promise<PageAnswer<{ result: string | null }>> {
  const context = (
    document as unknown as {
      modelContext?: {
        getTools?: () => Promise<{ name: string }[]>;
        executeTool?: (tool: unknown, input: unknown) => Promise<unknown>;
      };
    }
  ).modelContext;
  if (!context?.getTools || !context.executeTool)
    return {
      ok: false,
      error:
        'This page has no WebMCP (document.modelContext): it needs Chrome 155 or later with WebMCP on.',
    };
  const tools = await context.getTools();
  const tool = tools.find((t) => t.name === name);
  if (!tool)
    return {
      ok: false,
      error: `This page has no tool ${name}. Its tools: ${tools.map((t) => t.name).join(', ') || 'none'}.`,
    };
  const messageOf = (error: unknown) =>
    error instanceof Error ? error.message : String(error);
  let result: unknown;
  try {
    result = await context.executeTool(tool, input);
  } catch (error) {
    // A Chrome before 155 takes the input as JSON text; refused before the
    // tool runs, so trying again doesn't run it twice.
    if (!messageOf(error).startsWith('Failed to parse input'))
      return { ok: false, error: `${name} failed: ${messageOf(error)}` };
    try {
      result = await context.executeTool(tool, JSON.stringify(input));
    } catch (again) {
      return { ok: false, error: `${name} failed: ${messageOf(again)}` };
    }
  }
  return {
    ok: true,
    result:
      result === null || result === undefined
        ? null
        : typeof result === 'string'
          ? result
          : JSON.stringify(result),
  };
}

/**
 * Where an element is on the page (document pixels), by CSS selector or by
 * the words it shows (the smallest element showing them); why not, when
 * none is there. Serialized into the page, like the tools' functions.
 */
export function elementBox(
  selector: string | null,
  text: string | null,
): PageAnswer<{ x: number; y: number; width: number; height: number }> {
  let element: Element | null = null;
  if (selector) {
    try {
      element = document.querySelector(selector);
    } catch {
      return { ok: false, error: `${selector} isn’t a CSS selector.` };
    }
  } else if (text) {
    const wanted = text.trim().toLowerCase().replace(/\s+/g, ' ');
    // In document order an element comes before what it holds: the last
    // match inside the one before is the smallest showing the words.
    for (const node of Array.from(document.body.querySelectorAll('*'))) {
      const shown = ((node as HTMLElement).innerText ?? '')
        .toLowerCase()
        .replace(/\s+/g, ' ');
      if (!shown.includes(wanted)) continue;
      if (!element || element.contains(node)) element = node;
    }
  }
  if (!element)
    return {
      ok: false,
      error: selector
        ? `Nothing on this page matches ${selector}.`
        : `Nothing on this page shows “${text}”.`,
    };
  const rect = element.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1)
    return {
      ok: false,
      error: `${selector ?? `What shows “${text}”`} isn’t shown (it has no size).`,
    };
  return {
    ok: true,
    x: rect.left + window.scrollX,
    y: rect.top + window.scrollY,
    width: rect.width,
    height: rect.height,
  };
}

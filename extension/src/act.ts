// Reading and acting on a page with the debugger (docs/plans/browser-bridge.md
// › Interaction): the accessibility tree as an outline (`snapshot`), and
// trusted input on an element by its ref (`act`): Chrome sends it as the
// user's own, so a page can't tell it from a click or a key.

import type { PageAct, PageSnapshot } from '../../src/shared/browser';
import {
  axOutline,
  keyStroke,
  type AxNode,
} from '../../src/shared/page-snapshot';
import { holding } from './debuggee';

type Target = chrome.debugger.Debuggee;

const send = <T>(
  target: Target,
  method: string,
  params: Record<string, unknown> = {},
) => chrome.debugger.sendCommand(target, method, params) as Promise<T>;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function outlineOf(tabId: number): Promise<PageSnapshot> {
  const target = { tabId };
  await send(target, 'Accessibility.enable');
  const { nodes } = await send<{ nodes: AxNode[] }>(
    target,
    'Accessibility.getFullAXTree',
  );
  const tab = await chrome.tabs.get(tabId);
  return { url: tab.url ?? '', title: tab.title ?? '', ...axOutline(nodes) };
}

/** The page's accessibility tree as an outline, each element with its ref. */
export const snapshot = (tabId: number) =>
  holding(tabId, () => outlineOf(tabId));

/** Where an element is now, scrolled into view: its middle, in the viewport. */
async function middleOf(target: Target, ref: number) {
  await send(target, 'DOM.scrollIntoViewIfNeeded', {
    backendNodeId: ref,
  }).catch(() => undefined);
  let quad: number[];
  try {
    const { model } = await send<{ model: { content: number[] } }>(
      target,
      'DOM.getBoxModel',
      { backendNodeId: ref },
    );
    quad = model.content;
  } catch {
    throw new Error(
      `No element [ref=${ref}] on the page now: take a snapshot again.`,
    );
  }
  const xs = [quad[0], quad[2], quad[4], quad[6]];
  const ys = [quad[1], quad[3], quad[5], quad[7]];
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

/** The viewport's middle, for a scroll of the page itself. */
async function viewportMiddle(target: Target) {
  const { cssVisualViewport } = await send<{
    cssVisualViewport: { clientWidth: number; clientHeight: number };
  }>(target, 'Page.getLayoutMetrics');
  return {
    x: cssVisualViewport.clientWidth / 2,
    y: cssVisualViewport.clientHeight / 2,
  };
}

const mouse = (
  target: Target,
  type: string,
  at: { x: number; y: number },
  extra = {},
) => send(target, 'Input.dispatchMouseEvent', { type, ...at, ...extra });

async function click(target: Target, ref: number) {
  const at = await middleOf(target, ref);
  await mouse(target, 'mouseMoved', at);
  await mouse(target, 'mousePressed', at, { button: 'left', clickCount: 1 });
  await mouse(target, 'mouseReleased', at, { button: 'left', clickCount: 1 });
}

async function press(target: Target, name: string) {
  const stroke = keyStroke(name);
  if (!stroke) throw new Error(`No key ${name}.`);
  const base = {
    key: stroke.key,
    code: stroke.code,
    windowsVirtualKeyCode: stroke.keyCode,
  };
  await send(target, 'Input.dispatchKeyEvent', {
    type: stroke.text ? 'keyDown' : 'rawKeyDown',
    ...base,
    ...(stroke.text ? { text: stroke.text } : {}),
  });
  await send(target, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/** Does the act, then reads the page again once it settles a moment. */
export const act = (tabId: number, what: PageAct) =>
  holding(tabId, async () => {
    const target = { tabId };
    switch (what.do) {
      case 'click':
        await click(target, what.ref);
        break;
      case 'type':
        await click(target, what.ref);
        await send(target, 'DOM.focus', { backendNodeId: what.ref }).catch(
          () => undefined,
        );
        await send(target, 'Input.insertText', { text: what.text });
        if (what.submit) await press(target, 'Enter');
        break;
      case 'key':
        await press(target, what.key);
        break;
      case 'scroll': {
        const at =
          what.ref === undefined
            ? await viewportMiddle(target)
            : await middleOf(target, what.ref);
        await mouse(target, 'mouseWheel', at, { deltaX: 0, deltaY: what.down });
        break;
      }
      case 'hover':
        await mouse(target, 'mouseMoved', await middleOf(target, what.ref));
        break;
    }
    await sleep(400);
    return outlineOf(tabId);
  });

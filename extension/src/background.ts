// The extension's service worker (docs/plans/browser-bridge.md): connected to
// Relay through the native host, it reports the tabs on sites the user turned
// on, each with its WebMCP tools, and answers Relay's calls on them. A site
// that's off is refused here, whatever Relay asks.

import {
  NATIVE_HOST,
  VIDEO_DEFAULTS,
  shotEncoding,
  type BridgeParams,
  type ExtensionTab,
  type FromExtension,
  type PageTool,
  type ToExtension,
} from '../../src/shared/browser';
import { hostOf, isOn, type SiteRule } from '../../src/shared/browser-sites';
import { loadRules } from './sites';
import { pictureOf, type ElementQuery } from './capture';
import { startRecording, stopRecording } from './record';
import {
  finishItself,
  onVideoChange,
  onVideoStoppedItself,
  startVideo,
  stopVideo,
  videoChunk,
  videoOf,
} from './video';
import { elementBox, readPageTools, runPageTool } from './webmcp';
import type { PopupState, PopupVideo } from './messages';

let rules: SiteRule[] = [];
let port: chrome.runtime.Port | null = null;
/** Relay answers on the other side of the host. */
let relay = false;
/** The host itself couldn't start (not installed): why. */
let hostError: string | null = null;
/** Each on tab's tools when last read. */
const toolsOf = new Map<number, PageTool[]>();

const on = (url: string | undefined) => {
  const host = url ? hostOf(url) : null;
  return host !== null && isOn(rules, host);
};

const send = (message: FromExtension) => {
  if (port && relay) port.postMessage(message);
};

// ── Tabs ──────────────────────────────────────────────────────────────────

async function onTabs(): Promise<ExtensionTab[]> {
  const tabs = await chrome.tabs.query({});
  return tabs
    .filter((tab) => tab.id !== undefined && on(tab.url))
    .map((tab) => ({
      tabId: tab.id as number,
      url: tab.url ?? '',
      title: tab.title ?? '',
      active: tab.active,
      tools: toolsOf.get(tab.id as number) ?? [],
      ...(videoOf(tab.id as number) ? { video: true } : {}),
    }));
}

let reportTimer: ReturnType<typeof setTimeout> | null = null;
/** Tells Relay the tabs, once things settle. */
function report() {
  if (reportTimer) clearTimeout(reportTimer);
  reportTimer = setTimeout(async () => {
    reportTimer = null;
    send({ type: 'tabs', tabs: await onTabs() });
  }, 150);
}

async function badge(tabId: number, url: string | undefined) {
  const tools = toolsOf.get(tabId);
  await chrome.action
    .setBadgeText({
      tabId,
      text: on(url) ? String(tools?.length ?? 0) : '',
    })
    .catch(() => undefined);
}

/** Reads a tab's tools again (it loaded, or its site was turned on). */
async function refresh(tabId: number) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return;
  if (!on(tab.url)) {
    toolsOf.delete(tabId);
  } else {
    const answer = await inPage(tabId, readPageTools, []).catch(() => null);
    toolsOf.set(tabId, answer?.ok ? answer.tools : []);
  }
  await badge(tabId, tab.url);
  report();
}

async function refreshAll() {
  for (const tab of await chrome.tabs.query({}))
    if (tab.id !== undefined) await refresh(tab.id);
}

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url) toolsOf.delete(tabId);
  if (change.status === 'complete') void refresh(tabId);
  else if (change.url) report();
});
chrome.tabs.onRemoved.addListener((tabId) => {
  toolsOf.delete(tabId);
  report();
});
chrome.tabs.onActivated.addListener(() => report());

// ── Calls from Relay ──────────────────────────────────────────────────────

/** Runs `func` in the tab's page, in the page's own world. */
async function inPage<A extends unknown[], R>(
  tabId: number,
  func: (...args: A) => R,
  args: A,
): Promise<Awaited<R>> {
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    func,
    args,
  });
  return frame?.result as Awaited<R>;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The tab, if the extension is on for its site; else why not. */
async function allowed(tabId: number) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) throw new Error(`Tab ${tabId} is closed.`);
  if (!on(tab.url))
    throw new Error(
      `Relay’s extension is off for ${hostOf(tab.url ?? '') ?? 'this page'}. Turn it on from its toolbar button.`,
    );
  return tab;
}

const handlers = {
  async tools({ tabId }: BridgeParams['tools']) {
    const tab = await allowed(tabId);
    const answer = await inPage(tabId, readPageTools, []);
    if (!answer?.ok)
      throw new Error(answer?.error ?? 'The page didn’t answer.');
    toolsOf.set(tabId, answer.tools);
    void badge(tabId, tab.url);
    report();
    return { url: tab.url ?? '', tools: answer.tools };
  },

  async call({ tabId, tool, input }: BridgeParams['call']) {
    const before = await allowed(tabId);
    let answer: Awaited<ReturnType<typeof runPageTool>> | null = null;
    let unloaded = false;
    try {
      answer = await inPage(tabId, runPageTool, [tool, input]);
    } catch (error) {
      // The page went away while the tool ran: it navigated.
      if (!/unload|removed|navigat|closed|frame/i.test(messageOf(error)))
        throw error;
      unloaded = true;
    }
    if (answer && !answer.ok) throw new Error(answer.error);
    const after = await chrome.tabs.get(tabId).catch(() => before);
    const result = answer?.ok ? answer.result : null;
    return {
      result,
      navigated: unloaded || result === null || after.url !== before.url,
      url: after.url ?? '',
    };
  },

  async screenshot({ tabId, ...area }: BridgeParams['screenshot']) {
    const tab = await allowed(tabId);
    if (!tab.active)
      throw new Error(
        'Only the tab shown in its window can be pictured: show it first.',
      );
    let query: ElementQuery | undefined;
    if (area.selector || area.text) {
      query = { selector: area.selector ?? null, text: area.text ?? null };
      // Said at once when there's no such element, before Chrome's
      // debugging bar shows; found again once it has.
      const found = await inPage(tabId, elementBox, [
        query.selector,
        query.text,
      ]);
      if (!found?.ok)
        throw new Error(found?.error ?? 'The page didn’t answer.');
    }
    return pictureOf(tabId, {
      ...(query ? { element: query } : {}),
      full: !!area.fullPage,
      encoding: shotEncoding(area),
    });
  },

  async recordStart({ tabId, bodies }: BridgeParams['recordStart']) {
    const tab = await allowed(tabId);
    await startRecording(
      { id: tabId, url: tab.url, title: tab.title },
      { bodies },
    );
    return { recording: true as const };
  },

  async videoStart({ tabId, ...options }: BridgeParams['videoStart']) {
    const tab = await allowed(tabId);
    await startVideo({ id: tabId, url: tab.url, title: tab.title }, options);
    return { recording: true as const };
  },

  // A video, like a recording, is handed over whatever the site's switch
  // says now: it was on when it started.
  videoStop: ({ tabId }: BridgeParams['videoStop']) => stopVideo(tabId),

  videoChunk: ({ videoId, index, last }: BridgeParams['videoChunk']) =>
    videoChunk(videoId, index, last),

  // What was recorded is handed over whatever the site's switch says now: it
  // was on when the recording started.
  recordStop: ({ tabId }: BridgeParams['recordStop']) => stopRecording(tabId),
};

async function answer(message: ToExtension) {
  try {
    const run = handlers[message.method] as (
      params: unknown,
    ) => Promise<unknown>;
    if (!run) throw new Error(`Unknown call ${message.method}.`);
    const result = await run(message.params);
    send({ type: 'reply', id: message.id, ok: true, result });
  } catch (error) {
    send({ type: 'reply', id: message.id, ok: false, error: messageOf(error) });
  }
}

// ── The native host ───────────────────────────────────────────────────────

function connect() {
  if (port) return;
  hostError = null;
  const next = chrome.runtime.connectNative(NATIVE_HOST);
  port = next;
  next.onMessage.addListener((raw) => {
    const message = raw as ToExtension | { type: 'relay'; connected: boolean };
    if (message.type === 'relay') {
      relay = message.connected;
      if (relay) {
        send({
          type: 'hello',
          version: chrome.runtime.getManifest().version,
          browser: navigator.userAgent,
        });
        void onTabs().then((tabs) => send({ type: 'tabs', tabs }));
      }
      return;
    }
    if (message.type === 'call') void answer(message);
  });
  next.onDisconnect.addListener(() => {
    // Not installed (run ⌘K › Connect Chrome Extension in Relay), or Relay's
    // binary moved: tried again on the next alarm.
    hostError = chrome.runtime.lastError?.message ?? 'The native host stopped.';
    port = null;
    relay = false;
  });
}

// Wakes the worker now and then to connect again if the host was missing.
chrome.alarms.create('connect', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(() => connect());
chrome.runtime.onStartup.addListener(() => connect());
chrome.runtime.onInstalled.addListener(() => connect());

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.rules) return;
  rules = (changes.rules.newValue as SiteRule[] | undefined) ?? [];
  void refreshAll();
});

// ── The popup ─────────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((raw, _sender, sendResponse) => {
  const message = raw as { type: string; tabId?: number };
  if ((raw as { target?: string }).target === 'offscreen') return;
  if (message.type === 'popup:state') {
    const state: PopupState = {
      relay,
      host: port !== null,
      hostError,
      tools:
        message.tabId !== undefined ? (toolsOf.get(message.tabId) ?? []) : [],
      video: message.tabId !== undefined ? videoOf(message.tabId) : null,
    };
    sendResponse(state);
    return;
  }
  if (message.type === 'popup:video') {
    const { tabId, action } = message as unknown as PopupVideo;
    const run =
      action === 'start'
        ? chrome.tabs
            .get(tabId)
            .then((tab) =>
              on(tab.url)
                ? startVideo(
                    { id: tabId, url: tab.url, title: tab.title },
                    VIDEO_DEFAULTS,
                  )
                : Promise.reject(new Error('Relay is off for this site.')),
            )
        : finishItself(tabId);
    void run.then(
      () => sendResponse({ ok: true }),
      (error: unknown) => sendResponse({ ok: false, error: messageOf(error) }),
    );
    return true;
  }
  if (message.type === 'popup:connect') {
    connect();
    sendResponse(true);
  }
});

// A video's start or stop shows in the tabs Relay sees; one the browser
// stopped (the popup, the limit, the tab closing) is handed to Relay.
onVideoChange(() => report());
onVideoStoppedItself((tabId, video) =>
  send({ type: 'videoReady', tabId, video }),
);

void loadRules().then((loaded) => {
  rules = loaded;
  connect();
  void refreshAll();
});

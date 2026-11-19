// The toolbar popup: whether Relay is connected, the tab's site on or off
// (the host alone, or its domain with every subdomain), and the tools the
// page exposes.

import {
  hostOf,
  isOn,
  parentDomain,
  ruleFor,
} from '../../src/shared/browser-sites';
import type { PopupState, PopupVideo } from './messages';
import { loadRules, setSite } from './sites';

const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

async function draw() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = tab?.url ? hostOf(tab.url) : null;
  const rules = await loadRules();
  const state = await chrome.runtime.sendMessage<PopupState>({
    type: 'popup:state',
    tabId: tab?.id,
  });

  const relay = el('relay');
  relay.dataset.state = state.relay ? 'on' : 'off';
  relay.textContent = state.relay
    ? 'Connected'
    : state.host
      ? 'Relay isn’t running'
      : 'Not connected';
  relay.title = state.relay
    ? 'Relay can reach the sites you turn on.'
    : state.host
      ? 'Open Relay: the extension connects once it runs.'
      : `Run ⌘K › Connect Chrome Extension in Relay. ${state.hostError ?? ''}`;

  el('site').hidden = host === null;
  el('not-web').hidden = host !== null;
  if (host === null) return;

  const on = isOn(rules, host);
  const decider = ruleFor(rules, host);
  el('host').textContent = host;
  el<HTMLInputElement>('host-on').checked = on;
  el('because').textContent =
    decider && decider.pattern !== host
      ? `${on ? 'On' : 'Off'} by ${decider.pattern}`
      : '';

  const domain = parentDomain(host);
  el('domain-row').hidden = domain === null;
  if (domain) {
    el('domain').textContent = `*.${domain}`;
    el<HTMLInputElement>('domain-on').checked =
      rules.find((r) => r.pattern === `*.${domain}`)?.on ?? false;
  }

  // The user's turn here (a payment): what to do, and Done.
  el('handoff').hidden = !state.handoff;
  el('handoff-message').textContent = state.handoff ?? '';

  // Video: on a site that's on, kept by Relay, so only while it's connected.
  el('video-row').hidden = !on;
  const button = el<HTMLButtonElement>('video');
  const video = state.video;
  button.textContent = video ? 'Stop' : 'Record video';
  button.disabled = !video && !state.relay;
  el('video-note').textContent = video
    ? elapsed(video.startedAt)
    : state.relay
      ? 'Of this tab, kept in Relay'
      : 'Needs Relay running';
  recordingSince = video?.startedAt ?? null;
  tabId = tab?.id ?? null;

  el('tools-section').hidden = !on;
  el('tool-count').textContent = `(${state.tools.length})`;
  const list = el('tools');
  list.replaceChildren(
    ...state.tools.map((tool) => {
      const item = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = tool.name;
      item.append(name);
      item.title = tool.description;
      return item;
    }),
  );
}

async function toggle(pattern: () => string | null, box: HTMLInputElement) {
  const value = pattern();
  if (!value) return;
  const done = await setSite(value, box.checked);
  // Chrome's permission was refused: it stays as it was.
  if (!done) box.checked = !box.checked;
  await draw();
}

/** `0:42`: how long a video has run. */
const elapsed = (since: number) => {
  const seconds = Math.floor((Date.now() - since) / 1000);
  return `Recording · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

let recordingSince: number | null = null;
let tabId: number | null = null;
setInterval(() => {
  if (recordingSince !== null)
    el('video-note').textContent = elapsed(recordingSince);
}, 1000);

el<HTMLButtonElement>('video').addEventListener('click', async () => {
  if (tabId === null) return;
  const button = el<HTMLButtonElement>('video');
  button.disabled = true;
  const answer = await chrome.runtime.sendMessage<{
    ok: boolean;
    error?: string;
  }>({
    type: 'popup:video',
    tabId,
    action: recordingSince === null ? 'start' : 'stop',
  } satisfies PopupVideo);
  if (!answer.ok)
    el('video-note').textContent = answer.error ?? 'It didn’t work.';
  else await draw();
  button.disabled = false;
});

el<HTMLButtonElement>('handoff-done').addEventListener('click', async () => {
  if (tabId === null) return;
  await chrome.runtime.sendMessage({ type: 'popup:done', tabId });
  await draw();
});

const host = () => el('host').textContent;
const domain = () => el('domain').textContent;
el<HTMLInputElement>('host-on').addEventListener(
  'change',
  (event) => void toggle(host, event.target as HTMLInputElement),
);
el<HTMLInputElement>('domain-on').addEventListener(
  'change',
  (event) => void toggle(domain, event.target as HTMLInputElement),
);
el('manage').addEventListener('click', (event) => {
  event.preventDefault();
  void chrome.runtime.openOptionsPage();
});

void chrome.runtime.sendMessage({ type: 'popup:connect' });
void draw();

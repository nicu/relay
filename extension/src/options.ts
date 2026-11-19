// The options page: every site rule, each turned on or off or forgotten, and
// a new one added as on or blocked.

import {
  normalizePattern,
  type SiteRule,
} from '../../src/shared/browser-sites';
import { forgetSite, loadRules, setSite } from './sites';

const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const say = (text: string) => {
  const error = el('error');
  error.textContent = text;
  error.hidden = !text;
};

function row(rule: SiteRule) {
  const item = document.createElement('li');
  const pattern = document.createElement('span');
  pattern.className = 'pattern';
  pattern.textContent = rule.pattern;

  const box = document.createElement('input');
  box.type = 'checkbox';
  box.setAttribute('role', 'switch');
  box.checked = rule.on;
  box.title = rule.on ? 'On' : 'Blocked';
  box.addEventListener('change', async () => {
    if (!(await setSite(rule.pattern, box.checked)))
      say(`Chrome didn’t allow ${rule.pattern}.`);
    await draw();
  });

  const forget = document.createElement('button');
  forget.textContent = 'Remove';
  forget.addEventListener('click', async () => {
    await forgetSite(rule.pattern);
    await draw();
  });

  item.append(pattern, box, forget);
  return item;
}

async function draw() {
  const rules = (await loadRules()).sort((a, b) =>
    a.pattern
      .replace(/^\*\./, '')
      .localeCompare(b.pattern.replace(/^\*\./, '')),
  );
  el('rules').replaceChildren(...rules.map(row));
  el('empty').hidden = rules.length > 0;
}

el<HTMLFormElement>('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = el<HTMLInputElement>('pattern');
  const pattern = normalizePattern(input.value);
  if (!pattern) {
    say(
      'A host (booking.acme.com) or a domain with its subdomains (*.acme.com).',
    );
    return;
  }
  const on =
    ((event as SubmitEvent).submitter as HTMLButtonElement | null)?.value !==
    'off';
  if (!(await setSite(pattern, on))) {
    say(`Chrome didn’t allow ${pattern}.`);
    return;
  }
  say('');
  input.value = '';
  await draw();
});

void draw();

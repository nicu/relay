// The feature map (docs/plans/docs-tutorials.md): every user-visible feature
// of Relay, by area and by how far into the app it is (basic → hidden gem),
// which persona shows it, and what the Guide has for it so far (a clip, a
// screenshot, nothing). Made from docs/plans/feature-map.json into
// docs/plans/feature-map.html, one page with no outside requests:
// `node scripts/feature-map.mjs`.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const data = JSON.parse(readFileSync('docs/plans/feature-map.json', 'utf8'));

const TIERS = [
  ['basic', 'Basic', 'What everyone uses on day one'],
  ['everyday', 'Everyday', 'The common flows'],
  ['power', 'Power', 'Advanced flows and setups'],
  ['gem', 'Hidden gems', 'Little-known, and what Jira can’t do'],
];

const esc = (text) =>
  String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** A clip counts once it's recorded; until then its script makes it `scripted`. */
const recorded = (name) => existsSync(`website/static/clips/${name}.mp4`);
const media = (feature) =>
  feature.clips?.some(recorded)
    ? 'clip'
    : feature.clips?.length
      ? 'scripted'
      : feature.shots?.length
        ? 'shot'
        : 'none';

const persona = (id) => data.personas.find((p) => p.id === id);

function card(feature) {
  const m = media(feature);
  const who = (feature.personas ?? [])
    .map((id) => {
      const p = persona(id);
      return p
        ? `<i style="--c:${p.color}" title="${esc(p.name)}">${esc(p.name[0])}</i>`
        : '';
    })
    .join('');
  return `<div class="card ${m}${feature.vsJira ? ' jira' : ''}" data-text="${esc(
    `${feature.name} ${feature.what} ${feature.keys ?? ''}`.toLowerCase(),
  )}" data-personas="${esc((feature.personas ?? []).join(' '))}" data-media="${m}">
  <b>${esc(feature.name)}</b>${feature.keys ? ` <kbd>${esc(feature.keys)}</kbd>` : ''}
  <p>${esc(feature.what)}</p>
  <footer>${who}<span class="m">${m === 'clip' ? '▶ clip' : m === 'scripted' ? '◐ clip scripted' : m === 'shot' ? '▣ shot' : '○ to record'}</span>${
    feature.vsJira ? '<span class="vs">not in Jira</span>' : ''
  }</footer>
</div>`;
}

const grid = data.areas
  .map((area) => {
    const of = data.features.filter((f) => f.area === area.id);
    if (!of.length) return '';
    const cells = TIERS.map(
      ([tier]) =>
        `<div class="cell">${of
          .filter((f) => f.tier === tier)
          .map(card)
          .join('')}</div>`,
    ).join('');
    return `<section class="row"><h2>${esc(area.name)}<small>${of.length}</small></h2>${cells}</section>`;
  })
  .join('');

const journeys = data.journeys
  .map((j) => {
    const p = persona(j.persona);
    const steps = j.steps.map((step) => `<li>${esc(step)}</li>`).join('');
    return `<div class="journey" style="--c:${p?.color ?? '#888'}"><h3><i>${esc(
      p?.name?.[0] ?? '?',
    )}</i>${esc(p?.name ?? j.persona)} · ${esc(j.title)}</h3><ol>${steps}</ol></div>`;
  })
  .join('');

const counts = {
  all: data.features.length,
  clip: data.features.filter((f) => media(f) === 'clip').length,
  scripted: data.features.filter((f) => media(f) === 'scripted').length,
  shot: data.features.filter((f) => media(f) === 'shot').length,
  none: data.features.filter((f) => media(f) === 'none').length,
  jira: data.features.filter((f) => f.vsJira).length,
};

const personaButtons = data.personas
  .map(
    (p) =>
      `<button data-persona="${esc(p.id)}" style="--c:${p.color}"><i>${esc(p.name[0])}</i>${esc(p.name)}</button>`,
  )
  .join('');

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Relay feature map</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { --bg:#f6f6f8; --card:#fff; --ink:#1b1b22; --mute:#6b6b78; --line:#e3e3ea; --accent:#4f6bed; }
@media (prefers-color-scheme: dark) { :root { --bg:#16161b; --card:#202028; --ink:#ececf2; --mute:#9a9aa8; --line:#2e2e38; } }
* { box-sizing:border-box } body { margin:0; font:14px/1.4 -apple-system, system-ui, sans-serif; background:var(--bg); color:var(--ink); }
header.top { position:sticky; top:0; z-index:2; background:var(--bg); border-bottom:1px solid var(--line); padding:14px 20px; display:flex; gap:16px; align-items:center; flex-wrap:wrap; }
h1 { font-size:18px; margin:0 } .stats { color:var(--mute) } .stats b { color:var(--ink) }
input[type=search] { padding:7px 10px; border:1px solid var(--line); border-radius:8px; background:var(--card); color:var(--ink); min-width:240px }
button { border:1px solid var(--line); background:var(--card); color:var(--ink); border-radius:999px; padding:4px 10px 4px 4px; cursor:pointer; display:inline-flex; gap:6px; align-items:center }
button.on { outline:2px solid var(--c, var(--accent)) } button.plain { padding:4px 10px }
i { font-style:normal; display:inline-grid; place-items:center; width:20px; height:20px; border-radius:50%; background:var(--c); color:#fff; font-size:11px; font-weight:700 }
.heads, .row { display:grid; grid-template-columns:170px repeat(4, 1fr); gap:10px; padding:0 20px }
.heads { position:sticky; top:62px; z-index:1; background:var(--bg); padding-top:12px; padding-bottom:8px }
.heads div { font-weight:700 } .heads small { display:block; font-weight:400; color:var(--mute) }
.row { border-top:1px solid var(--line); padding-top:12px; padding-bottom:12px }
.row h2 { font-size:14px; margin:0 } .row h2 small { display:block; color:var(--mute); font-weight:400 }
.cell { display:flex; flex-direction:column; gap:8px }
.card { background:var(--card); border:1px solid var(--line); border-left:4px solid #c9c9d4; border-radius:8px; padding:8px 10px }
.card.shot { border-left-color:#e0a63a } .card.scripted { border-left-color:#8fd3ad; border-left-style:dashed } .card.clip { border-left-color:#3aa76d } .card.jira { box-shadow: inset 0 0 0 1px rgb(79 107 237 / .35) }
.card p { margin:4px 0 6px; color:var(--mute); font-size:12.5px }
.card footer { display:flex; gap:4px; align-items:center; font-size:11px; color:var(--mute) } .card footer .m { margin-left:auto }
.card .vs { background:rgb(79 107 237 / .14); color:var(--accent); border-radius:4px; padding:0 5px }
kbd { font:11px ui-monospace, monospace; border:1px solid var(--line); border-radius:4px; padding:0 4px; color:var(--mute) }
.hidden { display:none !important }
.journeys { padding:20px; display:grid; grid-template-columns:repeat(auto-fill, minmax(330px, 1fr)); gap:12px }
.journey { background:var(--card); border:1px solid var(--line); border-top:4px solid var(--c); border-radius:8px; padding:10px 14px }
.journey h3 { margin:0 0 6px; font-size:14px; display:flex; gap:8px; align-items:center } .journey i { background:var(--c) }
.journey ol { margin:0; padding-left:20px; color:var(--mute) } .journey li { margin:2px 0 }
h2.part { padding:20px 20px 0; margin:0; font-size:16px }
.legend { display:flex; gap:12px; color:var(--mute); font-size:12px } .legend span::before { content:''; display:inline-block; width:10px; height:10px; border-radius:2px; margin-right:4px; vertical-align:-1px; background:var(--k) }
</style></head><body>
<header class="top">
  <h1>Relay feature map</h1>
  <span class="stats"><b>${counts.all}</b> features · <b>${counts.clip}</b> with a clip · <b>${counts.scripted}</b> clip scripted · <b>${counts.shot}</b> with a screenshot · <b>${counts.none}</b> to record · <b>${counts.jira}</b> not in Jira</span>
  <input type="search" id="q" placeholder="Filter features…">
  ${personaButtons}
  <button class="plain" id="todo">Only to record</button>
  <button class="plain" id="jira">Only not in Jira</button>
  <span class="legend"><span style="--k:#3aa76d">clip</span><span style="--k:#e0a63a">shot</span><span style="--k:#c9c9d4">nothing yet</span></span>
</header>
<h2 class="part">Journeys: how each persona will show it</h2>
<div class="journeys">${journeys}</div>
<h2 class="part">Every feature, from basic to hidden gems</h2>
<div class="heads"><div></div>${TIERS.map(([, name, hint]) => `<div>${name}<small>${hint}</small></div>`).join('')}</div>
${grid}
<script>
const q = document.getElementById('q');
let who = null, todo = false, jira = false;
function apply() {
  const text = q.value.trim().toLowerCase();
  for (const card of document.querySelectorAll('.card')) {
    const show = (!text || card.dataset.text.includes(text))
      && (!who || card.dataset.personas.split(' ').includes(who))
      && (!todo || card.dataset.media === 'none')
      && (!jira || card.classList.contains('jira'));
    card.classList.toggle('hidden', !show);
  }
  for (const row of document.querySelectorAll('.row'))
    row.classList.toggle('hidden', !row.querySelector('.card:not(.hidden)'));
  for (const j of document.querySelectorAll('.journey'))
    j.classList.toggle('hidden', !!who && !j.textContent.includes(document.querySelector('[data-persona="' + who + '"]').textContent));
}
q.addEventListener('input', apply);
for (const b of document.querySelectorAll('[data-persona]'))
  b.addEventListener('click', () => {
    who = who === b.dataset.persona ? null : b.dataset.persona;
    for (const o of document.querySelectorAll('[data-persona]')) o.classList.toggle('on', o.dataset.persona === who);
    apply();
  });
document.getElementById('todo').addEventListener('click', (e) => { todo = !todo; e.currentTarget.classList.toggle('on', todo); apply(); });
document.getElementById('jira').addEventListener('click', (e) => { jira = !jira; e.currentTarget.classList.toggle('on', jira); apply(); });
</script>
</body></html>
`;

writeFileSync('docs/plans/feature-map.html', html);
// Formatted as the repository's files are, so lint passes as made.
execFileSync('npx', ['oxfmt', 'docs/plans/feature-map.html']);
console.log(
  `Feature map: ${counts.all} features (${counts.clip} clips, ${counts.scripted} scripted, ${counts.shot} shots, ${counts.none} to record).`,
);

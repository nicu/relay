// Answering a question from evidence (docs/plans/product-knowledge.md §5):
// gather statements, passages and code for the question's concepts and
// words, rank them by fixed rules, decide the result, and write the lead
// with templates. No model: the same knowledge and reading give the same
// answer, word for word, with the same id.

import type {
  Answer,
  AnswerResult,
  Cited,
  EvidenceGroup,
  QuestionKind,
  QuestionReading,
} from './api';
import { byCodeUnits, idOf } from './hash';
import { identifierWords, stem, stemsOf, tokens } from './question';
import {
  CURRENT,
  codeValue,
  type ConflictRecord,
  type Knowledge,
} from './relate';
import { dayStart, releaseName, utcDay } from './releases';
import {
  active,
  citeCode,
  citePassage,
  citeRecorded,
  citeStatement,
  codeRelease,
  codeTime,
  conflictView,
  statusOf,
  timeOf,
  type Uncited,
} from './views';
import type { CodeEvidence, Passage, PassageStatus, Statement } from './types';

/** Bump when a template's words change: answer ids change with it. */
export const TEMPLATE_VERSION = 2;

/** Most items a group shows, beyond those a conflict or the timeline needs. */
const GROUP_SIZE = 10;
/** Most passages shown as the closest evidence. */
const CLOSEST = 3;

export interface AnswerContext {
  /** Passages BM25 found for the question's words, best first (main's FTS). */
  hits: readonly string[];
}

interface Item {
  cited: Uncited;
  group: EvidenceGroup;
  /** Current and not replaced: a standing statement, code at HEAD, a recorded answer. */
  current: boolean;
  /** A statement, code or recorded answer, as opposed to a passage that mentions. */
  explicit: boolean;
  /** Says something about the question's words, not only its concepts. */
  answering: boolean;
  hits: number;
  conceptHits: number;
  place: number;
  pinned: boolean;
  statement?: Statement;
  code?: CodeEvidence;
}

const GROUP_ORDER: Record<'default' | 'should', EvidenceGroup[]> = {
  default: ['code', 'spec', 'decisions', 'planned', 'discussed', 'recorded'],
  should: ['spec', 'decisions', 'code', 'planned', 'discussed', 'recorded'],
};

/** The group a passage's status puts its evidence in. */
const GROUP_OF: Record<PassageStatus, EvidenceGroup> = {
  does: 'code',
  shipped: 'spec',
  pending: 'spec',
  planned: 'planned',
  discussed: 'discussed',
  rejected: 'discussed',
};

const NEEDS_AGENT =
  'Why something was chosen is a reason, not a rule: Relay reads rules and code, so it shows the closest evidence, and an agent can weigh it.';

/** The source's place: acceptance criteria over description over comment. */
function placeOf(passage: Passage | undefined): number {
  if (!passage) return 3;
  if (
    passage.headingPath.some((one) =>
      /acceptance criteria|requirements|rules|behaviou?r/i.test(one),
    )
  ) {
    return 0;
  }
  switch (passage.kind) {
    case 'spec':
      return 1;
    case 'summary':
      return 2;
    case 'comment':
      return 4;
    default:
      return 3;
  }
}

/** A time a reading names: a date's end, a release's date, a month's. */
function timeOfReading(
  knowledge: Knowledge,
  value: string | undefined,
  end: boolean,
): number | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return dayStart(value) + (end ? 86_400_000 - 1 : 0);
  }
  const release = knowledge.releases.find(value);
  const at = release && knowledge.releases.timeOf(release);
  return at === null || at === undefined
    ? null
    : at + (end ? 86_400_000 - 1 : 0);
}

/** Concepts and everything under them. */
function withChildren(knowledge: Knowledge, ids: string[]): Set<string> {
  const out = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const concept of knowledge.set.concepts) {
      if (
        !out.has(concept.id) &&
        concept.parents.some((parent) => out.has(parent))
      ) {
        out.add(concept.id);
        grew = true;
      }
    }
  }
  return out;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Adjacent word pairs of a text, by stem: `shipping insurance` → `ship insur`. */
function pairsOf(text: string): Set<string> {
  const stems = tokens(text).map((token) => stem(token.text));
  const pairs = new Set<string>();
  for (let i = 1; i < stems.length; i++)
    pairs.add(`${stems[i - 1]} ${stems[i]}`);
  return pairs;
}

const holdsPair = (text: string, anchors: Set<string>) =>
  [...pairsOf(text)].some((pair) => anchors.has(pair));

/**
 * Of the question's adjacent word pairs, the last one some passage holds:
 * what it asks about. Empty when the passages hold none of them.
 */
function anchorsOf(
  words: readonly string[],
  knowledge: Knowledge,
): Set<string> {
  const asked = new Set<string>();
  for (let i = 1; i < words.length; i++) {
    asked.add(`${stem(words[i - 1])} ${stem(words[i])}`);
  }
  if (!asked.size) return new Set();
  const held = new Set<string>();
  for (const passage of knowledge.passages.values()) {
    for (const pair of pairsOf(passage.text)) {
      if (asked.has(pair)) held.add(pair);
    }
  }
  // The last pair the text holds: what's asked about comes last in a
  // question ("does the order page show shipping insurance"). How often a
  // pair occurs says nothing: a topic is mentioned more, not less.
  const last = [...asked].reverse().find((pair) => held.has(pair));
  return new Set(last ? [last] : []);
}

/**
 * A listed value as the spec spells it (`csv` → `CSV` when a spec says CSV),
 * else with a capital.
 */
function spelled(value: string, specs: readonly string[]): string {
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
    'iu',
  );
  for (const spec of specs) {
    const found = pattern.exec(spec);
    if (found) return found[0];
  }
  return capital(value);
}

/** `A, B and C`. */
const listOf = (values: string[]) =>
  values.length <= 1
    ? (values[0] ?? '')
    : `${values.slice(0, -1).join(', ')} and ${values.at(-1)}`;

/** Words of `quote` the question named: its words, by stem, and its concepts' terms. */
function highlight(
  quote: string,
  stems: Set<string>,
  terms: string[],
): [number, number][] {
  const ranges: [number, number][] = [];
  for (const token of tokens(quote)) {
    if (stems.has(stem(token.text))) ranges.push([token.start, token.end]);
  }
  const lower = quote.toLowerCase();
  for (const term of terms) {
    const needle = term.toLowerCase();
    if (!needle) continue;
    for (
      let at = lower.indexOf(needle);
      at >= 0;
      at = lower.indexOf(needle, at + 1)
    ) {
      const before = at === 0 || !/[\p{L}\p{N}]/u.test(lower[at - 1]);
      const after =
        at + needle.length >= lower.length ||
        !/[\p{L}\p{N}]/u.test(lower[at + needle.length]);
      if (before && after) ranges.push([at, at + needle.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

/** `TRV-52, Done in 2.2.0`, `9c1d2e0 · relay-web`: where a citation stands. */
function standingOf(knowledge: Knowledge, cited: Uncited): string {
  const issue = cited.source.issueKey
    ? knowledge.issues.get(cited.source.issueKey)
    : undefined;
  // Done in a release that isn't out yet says so: done, not shipped.
  const pending =
    cited.release && !cited.release.released && cited.status === 'pending';
  const release = cited.release
    ? `, ${pending ? 'pending' : 'in'} ${cited.release.name}`
    : '';
  if (issue) return `${issue.key}, ${issue.status}${release}`;
  return `${cited.source.label}${release}`;
}

/**
 * Answers a question (plan §5). `reading` is how it was read (`readQuestion`,
 * or the edited chips); `context.hits` are the passages BM25 found for it.
 */
export function answer(
  question: string,
  reading: QuestionReading,
  knowledge: Knowledge,
  context: AnswerContext,
): Answer {
  const kind: QuestionKind = reading.kind;
  const asked = reading.concepts
    .map((one) => one.id)
    .filter((id) => knowledge.concepts.has(id));
  const concepts = withChildren(knowledge, asked);
  const stems = new Set(reading.words.map(stem));
  const needed = Math.max(1, Math.ceil(stems.size / 2));
  const cut = timeOfReading(knowledge, reading.asOf, true);
  const since = timeOfReading(knowledge, reading.since, false);
  const inTime = (at: number) =>
    (cut === null || at <= cut) && (since === null || at >= since);
  const terms = [...concepts].flatMap((id) => {
    const concept = knowledge.concepts.get(id);
    return concept ? [concept.name, ...concept.aliases] : [];
  });

  const wordHits = (words: Set<string>) =>
    [...stems].filter((one) => words.has(one)).length;
  const supersededNow = (statement: Statement) =>
    (knowledge.supersededBy.get(statement.id) ?? []).some((id) => {
      const newer = knowledge.statements.get(id);
      return (
        newer !== undefined && (cut === null || timeOf(knowledge, newer) <= cut)
      );
    });

  const items = new Map<string, Item>();
  const addStatement = (statement: Statement, pinned = false) => {
    const existing = items.get(statement.id);
    if (existing) {
      existing.pinned ||= pinned;
      return;
    }
    const status = statusOf(knowledge, statement);
    const words = stemsOf(statement.sentence);
    for (const word of statement.behaviour) words.add(stem(word));
    const hits = wordHits(words);
    const conceptHits = statement.concepts.filter((one) =>
      concepts.has(one.conceptId),
    ).length;
    const current = CURRENT.has(status) && !supersededNow(statement);
    const group: EvidenceGroup =
      statement.kind === 'decision' ? 'decisions' : GROUP_OF[status];
    items.set(statement.id, {
      cited: citeStatement(knowledge, statement),
      group,
      current,
      explicit: true,
      answering: stems.size === 0 || hits > 0,
      hits,
      conceptHits,
      place: placeOf(knowledge.passages.get(statement.passageId)),
      pinned,
      statement,
    });
  };
  const addCode = (
    code: CodeEvidence,
    pinned = false,
    current = code.rev === 'HEAD',
  ) => {
    const existing = items.get(code.id);
    if (existing) {
      existing.pinned ||= pinned;
      return;
    }
    const cited = citeCode(knowledge, code);
    // Identifiers as words: `sendPaymentReceipt` is about a payment receipt.
    const words = stemsOf(
      `${cited.quote} ${code.path} ${identifierWords(`${code.detail} ${code.symbol ?? ''}`).join(' ')}`,
    );
    const hits = wordHits(words);
    items.set(code.id, {
      cited,
      group: 'code',
      current,
      explicit: true,
      answering: stems.size === 0 || hits > 0,
      hits,
      conceptHits: code.conceptIds.filter((id) => concepts.has(id)).length,
      place: 3,
      pinned,
      code,
    });
  };

  // Gather (plan §5, step 2). Statements on the concepts, or, with none
  // named, with enough of the words.
  const statements = concepts.size
    ? [...concepts].flatMap((id) => knowledge.statementsOf.get(id) ?? [])
    : stems.size
      ? knowledge.set.statements
      : [];
  for (const statement of statements) {
    if (!inTime(timeOf(knowledge, statement))) continue;
    if (!concepts.size) {
      const words = stemsOf(statement.sentence);
      if (wordHits(words) < needed) continue;
    }
    addStatement(statement);
  }

  // Code: at HEAD, or as of a release, the latest revision by then; older
  // revisions of what's shown, for the timeline.
  const code = concepts.size
    ? [
        ...new Set(
          [...concepts].flatMap((id) => knowledge.codeOf.get(id) ?? []),
        ),
      ]
    : stems.size
      ? knowledge.set.code
      : [];
  const codeKey = (one: CodeEvidence) =>
    `${one.repo}|${one.path}|${one.kind}|${one.detail}`;
  const revOrder = (one: CodeEvidence) =>
    one.rev === 'HEAD' ? Infinity : codeTime(knowledge, one);
  const byKey = new Map<string, CodeEvidence[]>();
  for (const one of code) {
    if (cut !== null && revOrder(one) > cut) continue;
    byKey.set(codeKey(one), [...(byKey.get(codeKey(one)) ?? []), one]);
  }
  const revisions = new Map<string, CodeEvidence[]>();
  for (const [key, list] of byKey) {
    list.sort((a, b) => revOrder(a) - revOrder(b) || byCodeUnits(a.rev, b.rev));
    revisions.set(key, list);
    const latest = list.at(-1)!;
    if (cut === null && latest.rev !== 'HEAD') continue; // gone from HEAD
    if (
      !concepts.size &&
      wordHits(stemsOf(citeCode(knowledge, latest).quote)) < needed
    )
      continue;
    addCode(latest, false, true);
    for (const older of list.slice(0, -1)) {
      const was = citeCode(knowledge, older).quote;
      if (was !== citeCode(knowledge, latest).quote) addCode(older, true);
    }
  }

  // Recorded answers on these concepts, or, with none named, on these words.
  for (const recorded of knowledge.recorded) {
    const on = recorded.body.concepts.some((id) => concepts.has(id));
    const worded =
      !concepts.size &&
      wordHits(stemsOf(`${recorded.body.question} ${recorded.body.text}`)) >=
        needed;
    if (!on && !worded) continue;
    items.set(recorded.id, {
      cited: citeRecorded(recorded),
      group: 'recorded',
      current: true,
      explicit: true,
      answering: true,
      hits: stems.size,
      conceptHits: recorded.body.concepts.filter((id) => concepts.has(id))
        .length,
      place: 0,
      pinned: false,
    });
  }

  // Conflicts on what was gathered: both sides are shown.
  const sideId = (side: ConflictRecord['a']) =>
    side.kind === 'code' ? side.code.id : side.statement.id;
  let conflicts = knowledge.conflicts.filter(
    (one) =>
      active(one) &&
      [one.a, one.b].some((side) => items.get(sideId(side))?.answering) &&
      (!concepts.size || one.conceptIds.some((id) => concepts.has(id))),
  );
  for (const one of conflicts) {
    for (const side of [one.a, one.b]) {
      if (side.kind === 'code') addCode(side.code, true);
      else addStatement(side.statement, true);
    }
  }

  // Superseded statements shown beside what replaced them, for the timeline.
  for (const item of items.values()) {
    if (!item.statement) continue;
    for (const olderId of knowledge.supersedes.get(item.statement.id) ?? []) {
      if (items.has(olderId)) items.get(olderId)!.pinned = true;
    }
  }

  // Passages BM25 found, on the concepts, not already shown by a statement.
  const shownPassages = new Set(
    [...items.values()].flatMap((one) =>
      one.statement ? [one.statement.passageId] : [],
    ),
  );
  context.hits.forEach((passageId, rank) => {
    const passage = knowledge.passages.get(passageId);
    if (!passage || shownPassages.has(passageId) || items.has(passageId))
      return;
    if (concepts.size) {
      const on = [...(knowledge.conceptsOfPassage.get(passageId) ?? [])].some(
        (id) => concepts.has(id),
      );
      const named = terms.some((term) =>
        passage.text.toLowerCase().includes(term.toLowerCase()),
      );
      if (!on && !named) return;
    } else if (wordHits(stemsOf(passage.text)) < needed) {
      return;
    }
    const cited = citePassage(knowledge, passage);
    if (!inTime(cited.at)) return;
    const status = cited.status as Exclude<Uncited['status'], 'recorded'>;
    items.set(passageId, {
      cited,
      group: GROUP_OF[status],
      current: CURRENT.has(status),
      explicit: false,
      answering: false,
      hits: -rank - 1,
      conceptHits: 0,
      place: placeOf(passage),
      pinned: false,
    });
  });

  // With no concept named, the last pair of adjacent words the text holds
  // ("shipping insurance", not "order page") anchors the question: only
  // evidence holding that pair is about what was asked.
  let anchored = false;
  if (!concepts.size) {
    const anchors = anchorsOf(reading.words, knowledge);
    if (anchors.size) {
      anchored = true;
      for (const [id, item] of items) {
        if (!holdsPair(item.cited.quote, anchors)) items.delete(id);
      }
      // A conflict is about the question only if both its sides still are.
      conflicts = conflicts.filter(
        (one) => items.has(sideId(one.a)) && items.has(sideId(one.b)),
      );
    }
  }

  // Rank (plan §5, step 3): current over superseded; explicit statements
  // that answer over mere mentions; then words matched, recency, place.
  const rank = (a: Item, b: Item) =>
    Number(b.current) - Number(a.current) ||
    Number(b.explicit && b.answering) - Number(a.explicit && a.answering) ||
    Number(b.explicit) - Number(a.explicit) ||
    b.hits - a.hits ||
    b.conceptHits - a.conceptHits ||
    b.cited.at - a.cited.at ||
    a.place - b.place ||
    byCodeUnits(a.cited.id, b.cited.id);

  const order = kind === 'should' ? GROUP_ORDER.should : GROUP_ORDER.default;
  let n = 0;
  const numbered = new Map<string, Cited>();
  const kept: Item[] = [];
  const groups = order.flatMap((group) => {
    const ranked = [...items.values()]
      .filter((one) => one.group === group)
      .sort(rank);
    const shown = ranked.filter(
      (one, index) => index < GROUP_SIZE || one.pinned,
    );
    if (!shown.length) return [];
    return [
      {
        group,
        items: shown.map((one) => {
          const cited: Cited = {
            ...one.cited,
            n: ++n,
            highlight: highlight(one.cited.quote, stems, terms),
          };
          numbered.set(one.cited.id, cited);
          kept.push(one);
          return cited;
        }),
      },
    ];
  });
  const cite = (id: string) => numbered.get(id)?.n;

  // The result (plan §5, step 4).
  const answers = kept.filter(
    (one) =>
      one.explicit &&
      one.answering &&
      (one.current || (kind === 'should' && one.group === 'planned')),
  );
  // Nothing current answers, but a spec that was turned down does: deciding
  // not to is an answer too ("Rejected: … (NW-236, Won't Do)").
  const rejected = answers.length
    ? undefined
    : kept.find(
        (one) =>
          one.cited.status === 'rejected' &&
          ((one.statement && one.answering) ||
            // A passage holding the phrase asked about says as much.
            (anchored && !one.code)),
      );
  const found: AnswerResult = kept.length ? 'evidence-only' : 'no-evidence';
  const decided: AnswerResult = answers.length || rejected ? 'answered' : found;
  const result: AnswerResult =
    kind === 'why' ? found : conflicts.length ? 'conflicting' : decided;

  // The lead (plan §5, step 5), only when answered or conflicting.
  const lead: Answer['lead'] = [];
  const sentence = (text: string, ...ids: string[]) => {
    // Two conflicts can share a side: say it once.
    if (lead.some((one) => one.text === text)) return;
    const cites = ids.map(cite).filter((one) => one !== undefined);
    lead.push({ text, cites });
  };
  const quoteOf = (one: Item) =>
    one.code
      ? `Code: ${one.cited.quote} (${one.cited.source.label}).`
      : one.group === 'recorded'
        ? `Recorded: “${one.cited.quote}” (${one.cited.source.label}).`
        : `“${one.cited.quote}” (${standingOf(knowledge, one.cited)}).`;
  const planned = kept.find(
    (one) =>
      one.statement &&
      one.group === 'planned' &&
      one.answering &&
      statusOf(knowledge, one.statement) === 'planned',
  );
  const plannedSentence = () => {
    if (planned)
      sentence(
        `Planned: “${planned.cited.quote}” (${standingOf(knowledge, planned.cited)}).`,
        planned.cited.id,
      );
  };

  if (result === 'conflicting') {
    for (const one of conflicts.slice(0, 2)) {
      for (const side of [one.a, one.b]) {
        const item = items.get(sideId(side))!;
        sentence(
          item.code
            ? quoteOf(item)
            : `${item.group === 'planned' ? 'Planned' : 'Spec'}: ${quoteOf(item)}`,
          item.cited.id,
        );
      }
      sentence(`${capital(one.reason)}.`, sideId(one.a), sideId(one.b));
      const guard = [one.a, one.b].find(
        (side) => side.kind === 'code' && side.code.kind === 'guard',
      );
      if (guard)
        sentence(
          "The flag's live value isn't visible to Relay.",
          sideId(guard),
        );
    }
    plannedSentence();
  } else if (result === 'answered') {
    const values =
      kind === 'which'
        ? answers.find(
            (one) =>
              one.code?.kind === 'value' &&
              one.current &&
              Array.isArray(codeValue(one.code)),
          )
        : undefined;
    if (values?.code) {
      const specs = kept.flatMap((one) =>
        one.statement ? [one.statement.sentence] : [],
      );
      const list = (codeValue(values.code) as unknown[]).map((value) =>
        spelled(String(value), specs),
      );
      sentence(`${listOf(list)}.`, values.cited.id);
      const spec = kept.find(
        (one) => one.statement && one.current && one.group !== 'code',
      );
      if (spec) sentence(`Spec: ${quoteOf(spec)}`, spec.cited.id);
      const history = revisions.get(codeKey(values.code)) ?? [];
      const now = values.cited.quote;
      const firstNow = history.findIndex(
        (one) => citeCode(knowledge, one).quote === now,
      );
      const before = history[firstNow - 1];
      const since = history[firstNow];
      if (before && since && since.rev !== 'HEAD') {
        const old = codeValue(before);
        const label =
          codeRelease(knowledge, since)?.name ?? releaseName(since.rev);
        if (Array.isArray(old)) {
          sentence(
            `Before ${label}: ${listOf(old.map((value) => capital(String(value))))}.`,
            before.id,
          );
        }
      }
    } else if (rejected) {
      const issue = rejected.cited.source.issueKey
        ? knowledge.issues.get(rejected.cited.source.issueKey)
        : undefined;
      sentence(
        `Rejected: “${rejected.cited.quote}” (${
          issue
            ? `${issue.key}, ${issue.resolution ?? issue.status}`
            : rejected.cited.source.label
        }).`,
        rejected.cited.id,
      );
      plannedSentence();
    } else {
      const top = answers.find((one) => one.statement) ?? answers[0];
      sentence(
        planned && top !== planned ? `Today: ${quoteOf(top)}` : quoteOf(top),
        top.cited.id,
      );
      // Code in the lead only when it speaks to the question's words, or
      // its identifier echoes what the top statement says
      // (`sendPaymentReceipt` and "…the payment receipt…").
      const said = top.statement ? stemsOf(top.statement.sentence) : new Set();
      // A key's last part is what it is: `suppliers.priceList.maxRows` is
      // a maximum of rows, whatever the price list says.
      const echoes = (code: CodeEvidence) =>
        identifierWords(code.detail.split('.').at(-1) ?? '').filter((word) =>
          said.has(stem(word)),
        ).length >= 2;
      const code = kept.find(
        (one) =>
          one.code &&
          one.current &&
          one !== top &&
          (one.answering || echoes(one.code)),
      );
      if (code && top.statement) sentence(quoteOf(code), code.cited.id);
      if (top !== planned) plannedSentence();
    }
  }

  // The timeline: what replaced what, and code whose value moved; oldest first.
  const timeline: (Answer['timeline'][number] & { at: number })[] = [];
  for (const item of kept) {
    if (!item.statement) continue;
    for (const olderId of knowledge.supersedes.get(item.statement.id) ?? []) {
      const older = numbered.get(olderId);
      if (!older) continue;
      timeline.push({
        label: item.cited.release?.name ?? utcDay(item.cited.at).slice(0, 7),
        text: `“${older.quote}” → “${item.cited.quote}”`,
        cites: [older.n, numbered.get(item.cited.id)!.n],
        at: item.cited.at,
      });
    }
  }
  for (const list of revisions.values()) {
    const shown = list.filter((one) => numbered.has(one.id));
    if (shown.length < 2) continue;
    for (const one of shown) {
      const cited = numbered.get(one.id)!;
      timeline.push({
        label: one.rev === 'HEAD' ? 'Now' : (cited.release?.name ?? one.rev),
        text: cited.quote,
        cites: [cited.n],
        at: one.rev === 'HEAD' ? Infinity : cited.at,
      });
    }
  }
  timeline.sort(
    (a, b) =>
      a.at - b.at ||
      byCodeUnits(a.label, b.label) ||
      byCodeUnits(a.text, b.text),
  );

  // The nearest evidence, when nothing answers.
  const closest: Cited[] =
    result === 'no-evidence'
      ? context.hits
          .flatMap((id) => {
            const passage = knowledge.passages.get(id);
            return passage ? [passage] : [];
          })
          .slice(0, CLOSEST)
          .map((passage) => {
            const cited = citePassage(knowledge, passage);
            return {
              ...cited,
              n: ++n,
              highlight: highlight(cited.quote, stems, terms),
            };
          })
      : [];

  const conflictViews = conflicts.map((one) =>
    conflictView(knowledge, one, {
      a: cite(sideId(one.a)) ?? 0,
      b: cite(sideId(one.b)) ?? 0,
    }),
  );

  const evidence = [...groups.flatMap((group) => group.items), ...closest].map(
    (one) => one.id,
  );
  return {
    id: idOf(
      'answer',
      TEMPLATE_VERSION,
      evidence,
      conflicts.map((one) => [one.id, one.state]),
    ),
    question,
    reading,
    result,
    lead,
    groups,
    timeline: timeline.map(({ at: _at, ...rest }) => rest),
    conflicts: conflictViews,
    searched: knowledge.searched,
    closest,
    ...(kind === 'why' && { needsAgent: NEEDS_AGENT }),
  };
}

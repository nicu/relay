// The fixture corpus (fixtures/<name>.txt and <name>.expected.json), read
// without any test runner: whichever one the project adds parses a fixture,
// analyses it with fixtures/vocabulary.json and compares what it expects.
//
// A fixture starts with header lines, a blank line, then the text:
//   Kind: mail | comment | description   (default mail)
//   Subject: …
//   Date: 2026-11-03T09:30:00+02:00       (when it was sent)
//   Zone: Europe/Bucharest                (default UTC)
//   Order: dmy | mdy                      (default dmy)
//   To: / Cc: / Bcc: …                    (how the user is addressed)
//   Mention: yes                          (the user was @-mentioned)
// The user is always Alex Morgan, alex.morgan@example.com.

import type {
  Analysis,
  AnalysisInput,
  DateOrder,
  FoundDate,
  TextKind,
} from './types';

export const FIXTURE_ME = {
  names: ['Alex Morgan', 'Alex'],
  emails: ['alex.morgan@example.com'],
};

/** A fixture's text as the analyzer's input. */
export function parseFixture(txt: string): AnalysisInput {
  const source = txt.replace(/\r\n?/g, '\n');
  const blank = source.indexOf('\n\n');
  const head = blank < 0 ? source : source.slice(0, blank);
  const text = blank < 0 ? '' : source.slice(blank + 2);
  const headers = new Map<string, string>();
  for (const line of head.split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) {
      headers.set(
        line.slice(0, colon).trim().toLowerCase(),
        line.slice(colon + 1).trim(),
      );
    }
  }
  const input: AnalysisInput = {
    kind: (headers.get('kind') as TextKind | undefined) ?? 'mail',
    text,
    sentAt: Date.parse(headers.get('date') ?? ''),
    timeZone: headers.get('zone') ?? 'UTC',
    workingDays: [1, 2, 3, 4, 5],
    dateOrder: (headers.get('order') as DateOrder | undefined) ?? 'dmy',
    me: FIXTURE_ME,
  };
  const subject = headers.get('subject');
  if (subject) input.subject = subject;
  if (headers.has('to')) input.addressedToMe = 'to';
  else if (headers.has('cc')) input.addressedToMe = 'cc';
  else if (headers.has('bcc')) input.addressedToMe = 'bcc';
  else if (headers.has('mention')) input.addressedToMe = 'mention';
  return input;
}

/**
 * What a fixture asserts; every field optional, so one about deadlines
 * doesn't break when keyword scoring changes.
 */
export interface Expected {
  actionRequired?: string;
  urgency?: string;
  tone?: string;
  /** `YYYY-MM-DD`, `YYYY-MM-DD HH:MM`, or null for no due date. */
  due?: string | null;
  /** Days (`YYYY-MM-DD` or with ` HH:MM`) that must all be among the dates. */
  dates?: string[];
  /** Keywords that must be found (any case). */
  keywords?: string[];
  notKeywords?: string[];
  /** Text each of the main ideas holds, in order; their count must match. */
  mainIdeas?: string[];
  /** `kind:id` references that must be found, with tier: `issue:PAY-404@1`. */
  references?: string[];
  notReferences?: string[];
  /** Words a signal's evidence must hold: `{ "actionRequired": "confirm" }`. */
  evidence?: Partial<Record<'actionRequired' | 'urgency' | 'tone', string>>;
  /** Words no evidence, main idea or date may hold (dropped text). */
  notInSpans?: string[];
  cleaned?: Partial<Analysis['cleaned']>;
}

const dateText = (d: FoundDate) => (d.time ? `${d.day} ${d.time}` : d.day);

/** What doesn't match, one line each; empty when the fixture passes. */
export function compareExpected(
  expected: Expected,
  analysis: Analysis,
): string[] {
  const problems: string[] = [];
  const check = (what: string, want: unknown, got: unknown) => {
    if (want !== got) {
      problems.push(`${what}: expected ${String(want)}, got ${String(got)}`);
    }
  };
  for (const signal of ['actionRequired', 'urgency', 'tone'] as const) {
    if (expected[signal] !== undefined) {
      check(signal, expected[signal], analysis[signal].value);
    }
  }
  if (expected.due !== undefined) {
    const got = analysis.due ? dateText(analysis.due) : null;
    const want = expected.due;
    const same =
      want === null ? got === null : got === want || analysis.due?.day === want;
    if (!same) check('due', want, got);
  }
  const days = analysis.dates.map(dateText);
  for (const day of expected.dates ?? []) {
    if (!days.includes(day) && !analysis.dates.some((d) => d.day === day)) {
      problems.push(`dates: missing ${day} in [${days.join(', ')}]`);
    }
  }
  const keywords = analysis.keywords.map((k) => k.text.toLowerCase());
  for (const k of expected.keywords ?? []) {
    if (!keywords.includes(k.toLowerCase())) {
      problems.push(`keywords: missing "${k}" in [${keywords.join(', ')}]`);
    }
  }
  for (const k of expected.notKeywords ?? []) {
    if (keywords.includes(k.toLowerCase())) {
      problems.push(`keywords: unexpected "${k}"`);
    }
  }
  if (expected.mainIdeas) {
    const got = analysis.mainIdeas.map((s) => s.text);
    const ok =
      got.length === expected.mainIdeas.length &&
      expected.mainIdeas.every((want, i) => got[i].includes(want));
    if (!ok) {
      problems.push(
        `mainIdeas: expected ${JSON.stringify(expected.mainIdeas)}, got ${JSON.stringify(got)}`,
      );
    }
  }
  const refs = analysis.references.map((r) => `${r.kind}:${r.id}@${r.tier}`);
  for (const r of expected.references ?? []) {
    const found = r.includes('@')
      ? refs.includes(r)
      : refs.some((x) => x.startsWith(`${r}@`));
    if (!found) {
      problems.push(`references: missing ${r} in [${refs.join(', ')}]`);
    }
  }
  for (const r of expected.notReferences ?? []) {
    if (refs.some((x) => x === r || x.startsWith(`${r}@`))) {
      problems.push(`references: unexpected ${r}`);
    }
  }
  for (const [signal, words] of Object.entries(expected.evidence ?? {})) {
    const spans = analysis[signal as 'tone'].evidence.map((s) => s.text);
    if (!spans.some((s) => s.toLowerCase().includes(words.toLowerCase()))) {
      problems.push(
        `evidence.${signal}: no span holds "${words}" in ${JSON.stringify(spans)}`,
      );
    }
  }
  const spans = [
    ...analysis.actionRequired.evidence,
    ...analysis.urgency.evidence,
    ...analysis.tone.evidence,
    ...analysis.mainIdeas,
    ...analysis.dates.map((d) => d.evidence),
  ].map((s) => s.text.toLowerCase());
  for (const words of expected.notInSpans ?? []) {
    if (spans.some((s) => s.includes(words.toLowerCase()))) {
      problems.push(`notInSpans: "${words}" is in a span`);
    }
  }
  for (const [key, want] of Object.entries(expected.cleaned ?? {})) {
    check(`cleaned.${key}`, want, analysis.cleaned[key as 'cut']);
  }
  return problems;
}

// What `rules.check` reads about a draft in its place in the list
// (docs/rules.md › Heads-up). A dry run over gathered facts: nothing is
// stored, nothing notifies, the model never runs. Pure.

import { DAY_MS } from '../../shared/calendar';
import { PREVIEW_DAYS, type RuleExample } from '../../shared/rules/check';
import { isDayRule, isEventRule, type Rule } from '../../shared/rules/model';
import type { RuleOutcome } from '../../shared/rules/run';
import type { NotifyFor } from '../../shared/settings';
import { runRules } from './engine';
import { evaluate, type Subject } from './evaluate';
import { ruleExamples } from './examples';
import type { WorkContext } from './facts';
import { subjectsOf, type StoredFacts } from './gather';

/**
 * Its examples, and over the stored changes of the last 30 days, how many it
 * sends to Inbox and which other rules send the changes it matches there.
 */
export interface RuleExamination {
  examples: RuleExample[];
  /** The draft's examples with its own Stop off: what the rules below it would do. */
  unstopped: RuleExample[];
  /** Changes or subjects it would have sent to Inbox in the last 30 days. */
  sentToInbox: number;
  /**
   * Other rules sending changes the draft matches to Inbox (the draft's own
   * Stop off), over the examples and the last 30 days; `above`: before it.
   */
  inboxAlso: { id: string; name: string; above: boolean }[];
  /** Issue keys of the stored and involved issues. */
  known: Set<string>;
}

export interface ExamineInput {
  draft: Rule;
  /** The saved rule the draft takes the place of. */
  replaces?: string;
  /** The saved list. */
  saved: Rule[];
  stored: StoredFacts;
  /** Keys of the involved issues, read only when a rule needs them. */
  involved: () => Set<string>;
  me: string;
  now: number;
  work: WorkContext;
  notifyFor: NotifyFor;
}

type InboxAlso = RuleExamination['inboxAlso'][number];

/**
 * Every rule in list order with `draft` in its place: the saved rule it
 * `replaces`, else first (as a new rule is created). It runs as if on.
 */
function withDraft(saved: Rule[], draft: Rule, replaces?: string) {
  const unsaved: Rule = { ...draft, enabled: true };
  delete unsaved.problem;
  const index = replaces ? saved.findIndex((r) => r.id === replaces) : -1;
  const rules =
    index >= 0
      ? saved.map((r, i) => (i === index ? unsaved : r))
      : [unsaved, ...saved.filter((r) => r.id !== unsaved.id)];
  return { rules, draft: unsaved };
}

/** The draft without its own Stop: what would run below it. */
const unstop = (draft: Rule): Rule => ({
  ...draft,
  options: { ...draft.options, stopOnMatch: false },
});

/** Sends to Inbox in this outcome. */
const sendsToInbox = (o: RuleOutcome) =>
  o.matched &&
  o.actions.some((a) => a.do === 'needs_me' && a.status !== 'skipped');

/** A state, day or summary rule counts the issues and workdays it holds for now. */
function recentHolds(draft: Rule, input: ExamineInput) {
  if (!draft.then.some((a) => a.do === 'needs_me')) return 0;
  const { stored, me, now, work } = input;
  const involved = input.involved();
  const subjects: Subject[] = isDayRule(draft)
    ? stored.days.map((day) => ({ kind: 'day', day }))
    : [...stored.snap.facts.values()]
        .filter((issue) => involved.has(issue.key))
        .map((issue) => ({ kind: 'issue', issue }));
  return subjects.filter(
    (subject) => evaluate(draft, subject, { me, now, work }).matched,
  ).length;
}

/**
 * Over the last 30 days, with the draft's own Stop off: what it sends to
 * Inbox, and which other rules send the changes it matches there.
 */
function recentChanges(draft: Rule, rules: Rule[], input: ExamineInput) {
  const { stored, me, now, work } = input;
  const open = unstop(draft);
  const list = rules.map((r) => (r.id === draft.id ? open : r));
  const index = list.findIndex((r) => r.id === draft.id);
  const since = now - PREVIEW_DAYS * DAY_MS;
  const { result } = runRules({
    trigger: 'change',
    source: 'editor',
    dryRun: true,
    now,
    me,
    work,
    rules: list,
    events: subjectsOf(
      stored.snap.all.filter((e) => e.at >= since),
      stored.snap.facts,
    ),
    issues: [],
    days: [],
    holding: new Map(),
  });
  const inboxAlso = new Map<string, InboxAlso>();
  let sentToInbox = 0;
  for (const s of result.subjects) {
    const own = s.rules.find((o) => o.ruleId === draft.id);
    if (!own?.matched) continue;
    if (sendsToInbox(own)) sentToInbox += 1;
    for (const o of s.rules) {
      if (o.ruleId === draft.id || !sendsToInbox(o)) continue;
      inboxAlso.set(o.ruleId, {
        id: o.ruleId,
        name: o.ruleName,
        above: list.findIndex((r) => r.id === o.ruleId) < index,
      });
    }
  }
  return { sentToInbox, inboxAlso };
}

/** The examples it matches add to what the last 30 days showed. */
function addExamples(
  inboxAlso: Map<string, InboxAlso>,
  draft: Rule,
  rules: Rule[],
  unstopped: RuleExample[],
) {
  const index = rules.findIndex((r) => r.id === draft.id);
  for (const example of unstopped) {
    if (!example.matched) continue;
    for (const o of example.outcomes) {
      if (o.ruleId === draft.id || !sendsToInbox(o)) continue;
      if (inboxAlso.has(o.ruleId)) continue;
      inboxAlso.set(o.ruleId, {
        id: o.ruleId,
        name: o.ruleName,
        above: rules.findIndex((r) => r.id === o.ruleId) < index,
      });
    }
  }
}

/** What `rules.check` reads about the draft, every other enabled rule as saved. */
export function examineDraft(input: ExamineInput): RuleExamination {
  const { stored, me, now, work, notifyFor } = input;
  const { rules, draft } = withDraft(input.saved, input.draft, input.replaces);
  const context = { ...stored, me, now, work, notifyFor };
  const examples = ruleExamples({
    ...context,
    draft,
    rules,
    draftId: draft.id,
  });
  const open = unstop(draft);
  const stopsItself = isEventRule(draft) && draft.options.stopOnMatch;
  const unstopped = stopsItself
    ? ruleExamples({
        ...context,
        draft: open,
        rules: rules.map((r) => (r.id === draft.id ? open : r)),
        draftId: draft.id,
      })
    : examples;
  const known = new Set(stored.snap.facts.keys());
  if (!isEventRule(draft)) {
    const sentToInbox = recentHolds(draft, input);
    return { examples, unstopped, sentToInbox, inboxAlso: [], known };
  }
  const { sentToInbox, inboxAlso } = recentChanges(draft, rules, input);
  addExamples(inboxAlso, draft, rules, unstopped);
  return {
    examples,
    unstopped,
    sentToInbox,
    inboxAlso: [...inboxAlso.values()],
    known,
  };
}

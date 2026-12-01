// A timesheet draft's signals menu (reference/why-draft/new): the day's
// activity per source by half hour.

import {
  heatLevel,
  signalTone,
  slotOf,
  slotWindow,
  type SourceTone,
} from '../../shared/activity';
import { plural } from '../../shared/format';
import type { WorklogDraft } from '../../shared/data/models';
import type { DraftEvidence } from '../../shared/timesheet';
import type { HeatCell, IconName } from '../primitives';
import { slotAxis } from './activityHeatmap';

export interface DraftLane {
  name: string;
  icon: IconName;
  tone: SourceTone;
  cells: HeatCell[];
}

/**
 * The draft's day by half hour (08–21, wider for signals outside): a row
 * for Jira and each repository it has signals from (by its place in
 * Settings), labels every two hours,
 * and when the first and last signals were.
 */
export function draftLanes(draft: WorklogDraft, repos: readonly string[]) {
  const window = slotWindow(draft.evidence);
  const sources = new Map<string, DraftEvidence[]>();
  for (const signal of draft.evidence) {
    const name = signal.commit?.repo ?? 'Jira';
    sources.set(name, [...(sources.get(name) ?? []), signal]);
  }
  const names = [...sources.keys()].sort((a, b) =>
    a === 'Jira' ? -1 : b === 'Jira' ? 1 : repos.indexOf(a) - repos.indexOf(b),
  );
  const lanes: DraftLane[] = names.map((name) => {
    const signals = sources.get(name)!;
    const counts = Array.from({ length: window.count }, () => 0);
    for (const signal of signals)
      counts[slotOf(signal.at, window.fromHour)] += 1;
    const max = Math.max(...counts);
    return {
      name,
      icon: name === 'Jira' ? 'diamond-hollow' : 'repo',
      tone: signalTone(signals[0].commit?.repo, repos),
      cells: counts.map((n) => ({ level: heatLevel(n, max), label: '' })),
    };
  });
  const times = draft.evidence.map((s) => s.at);
  const first = times.length > 0 ? Math.min(...times) : null;
  const last = times.length > 0 ? Math.max(...times) : null;
  return {
    lanes,
    span: first !== null && last !== null ? { first, last } : null,
    axis: slotAxis(window),
  };
}

/** What Accept and Discard apply to, and how their buttons and rows say it. */
export interface AcceptScope {
  /** The selection's (something in view is selected), else all in view. */
  selected: boolean;
  accept: { ids: string[]; label: string };
  discard: { ids: string[]; label: string };
}

/**
 * Accept and Discard on the Timesheet: on the selection when something in
 * view is selected (`Accept 3 Selected`), else on everything in view
 * (`Accept All 12 in Week of Nov 9`), so a label never says all when it
 * means the selection. Accept takes drafts and stopped timers' entries;
 * Discard only drafts (a timer is deleted from its own menu).
 */
export function acceptScope(
  inView: readonly WorklogDraft[],
  selection: ReadonlySet<string>,
  where: string,
): AcceptScope {
  const acceptable = inView.filter(
    (entry) => !entry.timer || entry.timer.runningSince === null,
  );
  const discardable = inView.filter((entry) => !entry.timer);
  const selected = inView.some((entry) => selection.has(entry.id));
  if (selected) {
    const accept = acceptable.filter((entry) => selection.has(entry.id));
    const discard = discardable.filter((entry) => selection.has(entry.id));
    return {
      selected,
      accept: {
        ids: accept.map((entry) => entry.id),
        label: `Accept ${accept.length} selected`,
      },
      discard: {
        ids: discard.map((entry) => entry.id),
        label: `Discard ${plural(discard.length, 'selected draft', 'selected drafts')}`,
      },
    };
  }
  return {
    selected,
    accept: {
      ids: acceptable.map((entry) => entry.id),
      label: `Accept all ${acceptable.length} in ${where}`,
    },
    discard: {
      ids: discardable.map((entry) => entry.id),
      label: `Discard all ${plural(discardable.length, 'draft', 'drafts')} in ${where}`,
    },
  };
}

/**
 * The Timesheet header's step (docs/plans/timesheet-steps.md › Phase 1):
 * Accept when the range shows anything to accept (`acceptScope`: the
 * selection, else all in view; a running timer's entry isn't), else Create
 * drafts for what it shows. One at a time: making drafts again once there
 * are some is a choice, kept in the Drafts menu.
 */
export interface DraftStep {
  id: 'create-drafts' | 'accept-drafts';
  icon: 'plus' | 'check';
  label: string;
  /** Its tooltip's name: what it takes. */
  title: string;
  command: 'timesheet.generate' | 'timesheet.acceptAllDrafts';
}

export function draftStepTool(scope: AcceptScope, where: string): DraftStep {
  const count = scope.accept.ids.length;
  if (count === 0)
    return {
      id: 'create-drafts',
      icon: 'plus',
      label: 'Create drafts',
      title: `Create drafts for ${where}`,
      command: 'timesheet.generate',
    };
  return {
    id: 'accept-drafts',
    icon: 'check',
    label: scope.selected ? `Accept ${count} selected` : `Accept ${count}`,
    title: scope.accept.label,
    command: 'timesheet.acceptAllDrafts',
  };
}

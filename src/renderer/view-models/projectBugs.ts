// A project's Bugs view, shaped for its presenters (board 6): the files bug
// fixes changed and bugs by component as bars against the busiest, and the
// bounce-backs as the list's rows, each with what it did.

import {
  bugRangeTitle,
  BUG_RANGES,
  type BounceBackRow,
  type BugHotspots,
  type BugRangeKind,
} from '../../shared/bug-evidence';
import type { Issue } from '../../shared/data/models';
import type { SegmentedOption } from '../primitives';
import type { BugBar } from '../presenters/BugBarsPresenter';
import { issueRowBase, toViewItem, type IssueViewGroup } from './issueRow';

/** The range switch's options: `30 days`, `90 days`, `Since 4.1.0`. */
export function bugRangeOptions(
  lastRelease: string | null,
): SegmentedOption<BugRangeKind>[] {
  return BUG_RANGES.map((range) => ({
    value: range,
    label: bugRangeTitle(range, lastRelease),
  }));
}

const share = (amount: number, most: number) => (most > 0 ? amount / most : 0);

/** Where bug fixes land: a bar per file, its bugs against the most. */
export function fileBars(hotspots: BugHotspots): Omit<BugBar, 'onOpen'>[] {
  const most = Math.max(0, ...hotspots.files.map((f) => f.bugs.length));
  return hotspots.files.map((file) => ({
    id: `${file.repo}|${file.path}`,
    label: file.path,
    mono: true,
    segments: [
      {
        key: 'bugs',
        tone: 'bad',
        fraction: share(file.bugs.length, most),
      },
    ],
    count: String(file.bugs.length),
    detail: `${file.path}: ${file.evidence.text}`,
  }));
}

/** By component: bugs created against the most, the reopened share first. */
export function componentBars(hotspots: BugHotspots): BugBar[] {
  const most = Math.max(0, ...hotspots.components.map((c) => c.created));
  return hotspots.components.map((component) => ({
    id: component.name,
    label: component.name,
    segments: [
      {
        key: 'reopened',
        tone: 'bad',
        fraction: share(component.reopened, most),
      },
      {
        key: 'created',
        tone: 'rev',
        fraction: share(component.created - component.reopened, most),
      },
    ],
    count:
      component.reopened > 0
        ? `${component.created} · ${component.reopened} reopened`
        : String(component.created),
    detail: `${component.name}: ${component.evidence.text}`,
  }));
}

/**
 * Bounce-backs as the list's one group: each issue's row (as stored, else
 * as product knowledge has it) with what it did as its pill.
 */
export function bounceGroup(
  projectKey: string,
  rows: readonly BounceBackRow[],
  stored: ReadonlyMap<string, Issue>,
  now: number,
): IssueViewGroup[] {
  if (rows.length === 0) return [];
  return [
    {
      id: `bounce:${projectKey}`,
      title: 'Bounce-backs',
      marker: { kind: 'dot', tone: 'bad' },
      detail: 'reopened, or moved between the same two statuses 3+ times',
      issues: rows.map((row) => {
        const issue = stored.get(row.key);
        const tag = { label: row.evidence.text, tone: 'bad' as const };
        if (issue) return { ...toViewItem(issue, now), tag };
        const { key, summary, ...base } = issueRowBase({
          key: row.key,
          summary: row.summary,
          type: row.type,
          status: { id: '', ...row.status },
        });
        return { ...base, issueKey: key, title: summary, tag };
      }),
    },
  ];
}

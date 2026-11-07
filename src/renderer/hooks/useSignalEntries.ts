// The Signals menu's rows (reference/why-draft/new): what a timesheet draft
// or a standup line rests on, a row per kind of signal, several of a kind in
// a submenu of each with its time. A commit opens on its remote, a Jira
// change in the issue's activity, a worklog on its Worklogs tab.

import { createElement } from 'react';
import { signalTone } from '../../shared/activity';
import { formatClock, sentenceCase } from '../../shared/format';
import { withoutKey } from '../../shared/issue-key';
import {
  draftKindLabel,
  evidenceKinds,
  type DraftEvidence,
  type DraftKind,
} from '../../shared/timesheet';
import { Icon, SourceIcon } from '../primitives';
import { KIND_ICONS } from '../view-models/activityHeatmap';
import { useCalendarPrefs } from './useCalendarPrefs';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { useStore } from './useStore';

/** The rows for an issue's signals, by kind (commits first). */
export function useSignalEntries() {
  const { timeFormat } = useCalendarPrefs();
  const repos = (useStore('app.preferences')?.repositories ?? []).map(
    (repo) => repo.name,
  );
  const clock = (at: number) => formatClock(new Date(at), timeFormat);

  return (issueKey: string, evidence: readonly DraftEvidence[]) => {
    const open = (signal: DraftEvidence) => () => {
      if (signal.commit)
        void runCommand('activity.openCommit', {
          repo: signal.commit.repo,
          sha: signal.commit.sha,
        });
      else
        void runCommand('panel.showEvent', {
          key: issueKey,
          ...(signal.id ? { id: signal.id } : {}),
          at: signal.at,
          ...(signal.kind === 'worklog' ? { tab: 'worklogs' as const } : {}),
        });
    };
    const lead = (signal: DraftEvidence) =>
      createElement(SourceIcon, {
        name: KIND_ICONS[signal.kind],
        tone: signalTone(signal.commit?.repo, repos),
      });
    const labelOf = (signal: DraftEvidence) =>
      signal.commit
        ? withoutKey(signal.label, issueKey)
        : sentenceCase(signal.label);

    /** One signal in its submenu, with its time (a commit's short sha), in mono so they line up. */
    const signalRow = (signal: DraftEvidence): MenuEntry => ({
      label: labelOf(signal),
      lead: lead(signal),
      meta: signal.commit
        ? `${clock(signal.at)} · ${signal.commit.sha.slice(0, 7)}`
        : clock(signal.at),
      metaMono: true,
      run: open(signal),
    });

    /** A kind: its one signal, or `N commits ›` / the status path › and the rest. */
    const kindRow = (group: DraftKind): MenuEntry => {
      const { kind, signals } = group;
      const [first] = signals;
      if (signals.length === 1)
        return { label: labelOf(first), lead: lead(first), run: open(first) };
      const branch =
        kind === 'commit' &&
        new Set(signals.map((s) => s.commit?.branch)).size === 1 &&
        first.commit?.branch
          ? { repo: first.commit.repo, branch: first.commit.branch }
          : null;
      return {
        label: draftKindLabel(group),
        lead: lead(first),
        wide: true,
        submenu: () => [
          ...(branch
            ? [
                {
                  label: `Open ${branch.branch} in Browser`,
                  lead: createElement(Icon, { name: 'branch', size: 'sm' }),
                  run: () => void runCommand('activity.openBranch', branch),
                },
                { separator: true as const },
              ]
            : []),
          ...signals.map(signalRow),
        ],
        run: () => {},
      };
    };

    return evidenceKinds(evidence).map(kindRow);
  };
}

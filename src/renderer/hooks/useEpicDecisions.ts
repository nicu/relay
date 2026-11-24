import { useMemo } from 'react';
import { COMMANDS } from '../../shared/commands';
import type { Decision } from '../../shared/decisions';
import { useDecisions } from '../data/useDecisions';
import type { MenuPoint } from '../primitives';
import {
  decisionRowView,
  type DecisionRowView,
} from '../view-models/decisions';
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useNow } from './useNow';
import { errorMessage } from '../../shared/errors';

const NONE: Decision[] = [];

/** A command whose refusal shows as a toast. */
const run = (promise: Promise<unknown>) =>
  void promise.catch((error: unknown) =>
    runCommand('app.toast', {
      message: errorMessage(error),
    }),
  );

/**
 * An epic's Decisions in its rail (docs/plans/decision-record.md): its
 * decision record as rows; a row opens where it was decided, its menu
 * edits or removes it, and + records one. Every change is a `decisions.*`
 * command.
 */
export function useEpicDecisions(epicKey: string) {
  const decisions = useDecisions(epicKey).data ?? NONE;
  const now = useNow();
  const openMenu = useContextMenu();
  const rows = useMemo(
    () => decisions.map((one) => decisionRowView(one, now)),
    [decisions, now],
  );
  const byId = (row: DecisionRowView) =>
    decisions.find((one) => one.id === row.id);

  const open = (row: DecisionRowView) => {
    const source = byId(row)?.source;
    if (source) void runCommand('issue.open', { key: source.issueKey });
  };

  return {
    rows,
    add: () => void runCommand('decisions.record', { key: epicKey }),
    open,
    menu: (row: DecisionRowView, at?: MenuPoint) => {
      const source = byId(row)?.source;
      void openMenu(
        [
          ...(source
            ? [
                {
                  label: `Open ${source.issueKey}`,
                  run: () => open(row),
                },
                {
                  label:
                    source.kind === 'comment'
                      ? 'Open comment in browser'
                      : 'Open in browser',
                  run: () =>
                    void runCommand('issue.openInBrowser', {
                      key: source.issueKey,
                      ...(source.kind === 'comment'
                        ? { commentId: source.commentId }
                        : {}),
                    }),
                },
                { separator: true } as const,
              ]
            : []),
          {
            label: 'Copy text',
            run: () => void runCommand('app.copyText', { text: row.text }),
          },
          { separator: true } as const,
          {
            label: COMMANDS['decisions.openEditor'].title,
            run: () =>
              void runCommand('decisions.openEditor', { epicKey, id: row.id }),
          },
          {
            label: COMMANDS['decisions.remove'].title,
            run: () => run(runCommand('decisions.remove', { id: row.id })),
          },
        ],
        at,
      );
    },
  };
}

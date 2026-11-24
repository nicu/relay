import { useCallback, useMemo } from 'react';
import { COMMANDS, type CommandId } from '../../shared/commands';
import type { Issue } from '../../shared/data/models';
import { TRIAGE_KEYS } from '../../shared/keymap';
import { triageEmpty, untaken } from '../../shared/pages';
import { suggestionCount } from '../../shared/triage/suggest';
import { useIssueList } from '../data/useIssueList';
import { useTriageSuggestions } from '../data/useTriage';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import type { MenuEntry } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { IssuesPageContainer } from './IssuesPageContainer';
import type { TriageSuggestions } from '../../shared/triage/suggest';

/** None until the read arrives. */
const NO_SUGGESTIONS: Readonly<TriageSuggestions> = {};

/** A row's suggestion keys, by their row-menu entry (Suggestions ▸). */
const ROW_ENTRIES: CommandId[] = [
  'triage.acceptEpic',
  'triage.acceptAssignee',
  'triage.acceptSuggestions',
  'triage.dismissSuggestions',
];

/**
 * Triage (docs/plans/projects.md): open issues nobody has and no epic
 * holds, each marked `✦ N` when the record suggests something for it
 * (docs/plans/triage-suggestions.md), with the keys that accept or dismiss
 * those suggestions on the row or the selection, and ⇧⌥Y every row's.
 */
export function TriagePageContainer() {
  const projects = useStore('jira.projects');
  const { acceleratorFor } = usePlatform();
  const list = useIssueList('triage');
  const keys = useMemo(
    () => (list.data ?? []).filter(untaken).map((issue) => issue.key),
    [list.data],
  );
  const suggestions = useTriageSuggestions(keys).data ?? NO_SUGGESTIONS;
  const suggestedOf = useCallback(
    (issue: Issue) => suggestionCount(suggestions[issue.key]),
    [suggestions],
  );
  const withSuggestions = keys.filter(
    (key) => suggestionCount(suggestions[key]) > 0,
  );
  useCommandHandler(
    'triage.acceptAllSelected',
    () => void runCommand('triage.acceptAll', { keys: withSuggestions }),
    withSuggestions.length > 0,
  );

  // A row's key: the selection's when there is one, else the row's.
  const run = (
    id: CommandId,
    focused: string | undefined,
    selected: string[],
  ) => {
    const targets = selected.length > 0 ? selected : focused ? [focused] : [];
    if (id === 'triage.acceptAllSelected') {
      void runCommand('triage.acceptAllSelected', undefined);
    } else if (id === 'triage.acceptSuggestions') {
      if (targets.length > 0)
        void runCommand('triage.acceptSuggestions', {
          key: targets[0],
          keys: targets,
        });
    } else if (
      id === 'triage.acceptEpic' ||
      id === 'triage.acceptAssignee' ||
      id === 'triage.dismissSuggestions'
    ) {
      // The whole selection in one write: one undo step.
      if (targets.length > 0)
        void runCommand(id, { key: targets[0], keys: targets });
    }
  };

  const rowMenu = (key: string): MenuEntry[] =>
    suggestionCount(suggestions[key]) === 0
      ? []
      : [
          {
            label: 'Suggestions',
            submenu: () =>
              ROW_ENTRIES.map((id) => ({
                label: COMMANDS[id].title,
                accelerator: acceleratorFor(id),
                run: () => void runCommand(id as 'triage.acceptEpic', { key }),
              })),
            run: () => {},
          },
        ];

  return (
    <IssuesPageContainer
      key="triage"
      viewId="triage"
      title="Triage"
      list="triage"
      keep={untaken}
      byProject
      storageKey="relay.triage"
      loading="Loading issues to pick up…"
      empty={triageEmpty(projects)}
      suggestedOf={suggestedOf}
      ownKeys={{ ids: TRIAGE_KEYS, run }}
      rowMenu={rowMenu}
    />
  );
}

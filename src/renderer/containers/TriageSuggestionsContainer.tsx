import { useMemo } from 'react';
import { useTriageSuggestions } from '../data/useTriage';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import {
  issueMenu,
  useIssueEntries,
  useIssueLinks,
} from '../hooks/useIssueLinks';
import { usePlatform } from '../hooks/usePlatform';
import { RelatedRowPresenter } from '../presenters/RelatedRowPresenter';
import { TriageSuggestionsPresenter } from '../presenters/TriageSuggestionsPresenter';
import {
  triageBlockView,
  type SameWordsRow,
} from '../view-models/triageSuggestions';
import { RailListContainer } from './RailListContainer';

/**
 * Triage's Suggested block over the issue in its right panel
 * (docs/plans/triage-suggestions.md): what the stored record suggests,
 * each Accept, Dismiss and Link as duplicate a command with this issue as
 * its target. The issues with the same words are issue rows in the rail's
 * virtual list, as Connections' are: one opens its issue, its menu is the
 * issue's with Link as duplicate, shown on the row under the cursor too. Nothing when nothing is suggested: a wrong guess would
 * teach the block to be ignored.
 */
export function TriageSuggestionsContainer({ issueKey }: { issueKey: string }) {
  const keys = useMemo(() => [issueKey], [issueKey]);
  const suggestions = useTriageSuggestions(keys).data?.[issueKey];
  const linkFor = useIssueLinks();
  const { shortcutFor } = usePlatform();
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const view = useMemo(() => triageBlockView(suggestions ?? []), [suggestions]);
  if (view.rows.length === 0 && view.sameWords.length === 0) return null;

  const linkDuplicate = (otherKey: string) =>
    void runCommand('triage.accept', {
      key: issueKey,
      kind: 'sameWords',
      value: otherKey,
    });
  const duplicate = (otherKey: string) => ({
    label: 'Link as duplicate',
    title: `Link ${issueKey} as a duplicate of ${otherKey}`,
    onClick: () => linkDuplicate(otherKey),
    onFocusOnly: true,
  });
  return (
    <TriageSuggestionsPresenter
      view={view}
      linkFor={linkFor}
      shortcuts={{
        epic: shortcutFor('triage.acceptEpic'),
        assignee: shortcutFor('triage.acceptAssignee'),
      }}
      onAccept={(row) =>
        void runCommand('triage.accept', {
          key: issueKey,
          kind: row.kind,
          value: row.value,
        })
      }
      onDismiss={(row) =>
        void runCommand('triage.dismiss', {
          key: issueKey,
          kind: row.kind,
          value: row.value,
        })
      }
      sameWords={
        view.sameWords.length > 0 && (
          <RailListContainer<SameWordsRow>
            items={view.sameWords}
            getKey={(row) => row.key}
            getLabel={(row) => row.view.summary}
            label="Similar issues"
            renderItem={(row, state) => (
              <RelatedRowPresenter
                item={{ ...row.view, action: duplicate(row.key) }}
                focused={state.focused}
              />
            )}
            onOpen={(row) => void runCommand('issues.open', { key: row.key })}
            onMenu={(row, at) =>
              void openMenu(
                issueMenu(row.key, entriesFor(row.key, { localKeys: false }), {
                  fields: fieldEntries(row.key),
                  actions: [
                    {
                      label: 'Link as duplicate',
                      run: () => linkDuplicate(row.key),
                    },
                  ],
                }),
                at,
              )
            }
          />
        )
      }
    />
  );
}

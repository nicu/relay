import { useMemo } from 'react';
import { useTriageSuggestions } from '../data/useTriage';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { usePlatform } from '../hooks/usePlatform';
import { TriageSuggestionsPresenter } from '../presenters/TriageSuggestionsPresenter';
import { triageBlockView } from '../view-models/triageSuggestions';

/**
 * Triage's Suggested block over the issue in its right panel
 * (docs/plans/triage-suggestions.md): what the stored record suggests,
 * each Accept, Dismiss and Link as duplicate a command with this issue as
 * its target. Nothing when nothing is suggested: a wrong guess would
 * teach the block to be ignored.
 */
export function TriageSuggestionsContainer({ issueKey }: { issueKey: string }) {
  const keys = useMemo(() => [issueKey], [issueKey]);
  const suggestions = useTriageSuggestions(keys)[issueKey];
  const linkFor = useIssueLinks();
  const { shortcutFor } = usePlatform();
  const view = useMemo(() => triageBlockView(suggestions ?? []), [suggestions]);
  if (view.rows.length === 0 && view.sameWords.length === 0) return null;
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
      onLinkDuplicate={(otherKey) =>
        void runCommand('triage.accept', {
          key: issueKey,
          kind: 'sameWords',
          value: otherKey,
        })
      }
    />
  );
}

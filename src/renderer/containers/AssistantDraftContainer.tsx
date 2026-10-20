import { useState } from 'react';
import type { AssistantRun } from '../../shared/assistant';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { AssistantDraftPresenter } from '../presenters/AssistantDraftPresenter';
import { assistantDraftView } from '../view/assistantShape';

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

interface AssistantDraftContainerProps {
  issueKey: string;
  /** The issue's newest run (`latestRunFor`). */
  run: AssistantRun;
  /** The issue's composer is there to edit the draft in (`assistant.editDraft`). */
  canEdit: boolean;
}

/**
 * The Assistant's run for an issue, in its thread: ticks while it runs. Every
 * button runs a command: post and edit (`assistant.postDraft`,
 * `assistant.editDraft`, handled by the issue's panel), regenerate or retry
 * (`assistant.run`), discard (`assistant.dismiss`), cancel, settings.
 */
export function AssistantDraftContainer({
  issueKey,
  run,
  canEdit,
}: AssistantDraftContainerProps) {
  const running = run.state === 'running';
  // Seconds while it runs; ages after.
  const now = useNow(running ? 1000 : 60_000);
  const linkFor = useIssueLinks();
  const [basisOpen, setBasisOpen] = useState(false);

  const view = assistantDraftView(run, now);
  if (!view) return null;

  const dismiss = () => void runCommand('assistant.dismiss', { runId: run.id });

  return (
    <AssistantDraftPresenter
      view={view}
      basisOpen={basisOpen}
      onToggleBasis={() => setBasisOpen((open) => !open)}
      linkFor={linkFor}
      onOpenUrl={openUrl}
      onCancel={() => void runCommand('assistant.cancel', { runId: run.id })}
      onPost={() => void runCommand('assistant.postDraft', { key: issueKey })}
      onEdit={
        canEdit
          ? () => void runCommand('assistant.editDraft', { key: issueKey })
          : undefined
      }
      // A new run in its place: this one goes, the new one shows.
      onRegenerate={() => {
        dismiss();
        void runCommand('assistant.run', { key: issueKey, job: run.job });
      }}
      onDiscard={dismiss}
      onOpenSettings={() =>
        void runCommand('settings.open', {
          section: 'model',
          row:
            view.state === 'failed' && view.fix === 'repo'
              ? 'model.repos'
              : 'model.model',
        })
      }
    />
  );
}

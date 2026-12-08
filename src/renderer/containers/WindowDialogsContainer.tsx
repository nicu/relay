import type { WindowDialogs } from '../hooks/useWindowDialogs';
import { AccountSwitchContainer } from './AccountSwitchContainer';
import { ChangeSetReviewContainer } from './ChangeSetReviewContainer';
import { EditDialogPresenter } from '../presenters/EditDialogPresenter';
import { ExportViewerContainer } from './ExportViewerContainer';
import { DecisionDialogContainer } from './DecisionDialogContainer';
import { LogTimeContainer } from './LogTimeContainer';
import { PlaybookRunContainer } from './PlaybookRunContainer';
import { PluginSettingsContainer } from './PluginSettingsContainer';
import { MoveIssueContainer } from './MoveIssueContainer';
import { NewIssueContainer } from './NewIssueContainer';
import { QuickActionsContainer } from './QuickActionsContainer';
import { QuickOpenContainer } from './QuickOpenContainer';
import { RecheckInboxContainer } from './RecheckInboxContainer';
import { RuleFromEventContainer } from './RuleFromEventContainer';
import { TestingInstructionsContainer } from './TestingInstructionsContainer';

/** What the window has open over its page. */
export function WindowDialogsContainer({
  dialogs,
}: {
  dialogs: WindowDialogs;
}) {
  const { newIssue, logTime, move, recheck, ruleDraft } = dialogs;
  const { changeReview, decision, playbook, editing } = dialogs;
  const { pluginSettings, exportView } = dialogs;
  const closeEditing = () => dialogs.setEditing(null);
  return (
    <>
      {playbook && (
        <PlaybookRunContainer
          key={`${playbook.id}:${playbook.key}`}
          request={playbook}
          onClose={() => dialogs.setPlaybook(null)}
        />
      )}
      {newIssue && (
        <NewIssueContainer
          request={newIssue}
          onClose={() => dialogs.setNewIssue(null)}
        />
      )}
      {logTime && (
        <LogTimeContainer
          request={logTime}
          onClose={() => dialogs.setLogTime(null)}
        />
      )}
      {move && (
        <MoveIssueContainer
          key={`${move.key}:${move.statusId}`}
          request={move}
          onClose={() => dialogs.setMove(null)}
        />
      )}
      {changeReview && (
        <ChangeSetReviewContainer
          key={changeReview.id}
          request={changeReview}
          onStep={(id, decided) =>
            dialogs.setChangeReview({ id, queue: true, decided })
          }
          onClose={() => dialogs.setChangeReview(null)}
        />
      )}
      {decision && (
        <DecisionDialogContainer
          key={
            decision.mode === 'edit'
              ? decision.decision.id
              : JSON.stringify(decision.draft)
          }
          request={decision}
          onClose={() => dialogs.setDecision(null)}
        />
      )}
      {editing === 'quickActions' && (
        <EditDialogPresenter
          testId="quick-actions-dialog"
          title="Quick actions"
          onClose={closeEditing}
        >
          <QuickActionsContainer onClose={closeEditing} />
        </EditDialogPresenter>
      )}
      {editing === 'testingInstructions' && (
        <EditDialogPresenter
          testId="testing-instructions-dialog"
          title="Testing instructions"
          onClose={closeEditing}
        >
          <TestingInstructionsContainer />
        </EditDialogPresenter>
      )}
      {recheck && (
        <RecheckInboxContainer onClose={() => dialogs.setRecheck(false)} />
      )}
      {ruleDraft && (
        <RuleFromEventContainer
          key={ruleDraft.rule.id}
          request={ruleDraft}
          onClose={() => dialogs.setRuleDraft(null)}
        />
      )}
      <QuickOpenContainer />
      {/* A switch of account asking about changes not in Jira yet. */}
      <AccountSwitchContainer />
      {/* Over Settings › Plugins, whose list opens it. */}
      {pluginSettings && (
        <PluginSettingsContainer
          key={pluginSettings.plugin}
          request={pluginSettings}
          onClose={() => dialogs.setPluginSettings(null)}
        />
      )}
      {/* Over everything: a PDF a plugin made (an invoice, a report). */}
      {exportView && (
        <ExportViewerContainer
          key={exportView.shown}
          request={exportView}
          onClose={() => dialogs.setExportView(null)}
        />
      )}
    </>
  );
}

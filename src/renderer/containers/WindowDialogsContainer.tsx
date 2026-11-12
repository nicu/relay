import type { WindowDialogs } from '../hooks/useWindowDialogs';
import { ChangeSetReviewContainer } from './ChangeSetReviewContainer';
import { GroupEditorContainer } from './GroupEditorContainer';
import { LogTimeContainer } from './LogTimeContainer';
import { MoveIssueContainer } from './MoveIssueContainer';
import { NewIssueContainer } from './NewIssueContainer';
import { QuickOpenContainer } from './QuickOpenContainer';
import { RecheckInboxContainer } from './RecheckInboxContainer';
import { RuleFromEventContainer } from './RuleFromEventContainer';
import { SettingsContainer } from './SettingsContainer';

/** What the window has open over its page. */
export function WindowDialogsContainer({
  dialogs,
}: {
  dialogs: WindowDialogs;
}) {
  const { newIssue, logTime, move, recheck, ruleDraft } = dialogs;
  const { editingGroup, settings, changeReview } = dialogs;
  return (
    <>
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
      {editingGroup && (
        <GroupEditorContainer
          groupId={editingGroup}
          onClose={() => dialogs.setEditingGroup(null)}
        />
      )}
      {settings && (
        <SettingsContainer
          request={settings}
          onClose={() => dialogs.setSettings(null)}
        />
      )}
    </>
  );
}

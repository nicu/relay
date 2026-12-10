import { noticeAction } from '../../shared/notices';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';

/**
 * A notice that asks for an answer (`notify.post` with `sticky`: a new
 * branch's playbook, a move Jira refused, a timer that may have ended,
 * overtime), the oldest waiting in `app.notices`: Dismiss and its button
 * (else Open). Either closes it; the next waiting follows.
 */
export function NoticeDialogContainer() {
  const notice = useStore('app.notices')[0];
  if (!notice) return null;
  const { label, call } = noticeAction(notice);
  const dismiss = () => void runCommand('notify.dismiss', { key: notice.key });
  return (
    <ConfirmPresenter
      key={notice.key}
      testId="notice-dialog"
      title={notice.title}
      detail={notice.body ?? ''}
      cancelLabel="Dismiss"
      confirmLabel={label}
      onConfirm={() => {
        dismiss();
        void runCommand(call.id, call.params);
      }}
      onCancel={dismiss}
    />
  );
}

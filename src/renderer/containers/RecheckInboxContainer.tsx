import { useEffect, useState } from 'react';
import { plural } from '../../shared/format';
import { PREVIEW_DAYS } from '../../shared/rules/check';
import { saveImpactKeys, saveImpactText } from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useSaveImpact } from '../data/useSaveImpact';
import { runCommand } from '../hooks/useCommands';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';

type MailMoves = { toInbox: number; fromInbox: number };

/** `2 mail threads leave Inbox, 1 comes in`; empty when none move. */
function mailText({ toInbox, fromInbox }: MailMoves) {
  const parts = [
    fromInbox > 0 &&
      `${plural(fromInbox, 'mail thread')} ${fromInbox === 1 ? 'leaves' : 'leave'} Inbox`,
    toInbox > 0 &&
      `${plural(toInbox, 'mail thread')} ${toInbox === 1 ? 'comes' : 'come'} in`,
  ].filter(Boolean);
  return parts.join(', ');
}

/**
 * Re-check Inbox (`rules.resort`, docs/rules.md › Saving: stored changes):
 * the stored-changes question for every rule at once, with its counts, and
 * the stored mail the message rules would move (`mail.recheck` dry run);
 * Apply re-decides both (the changes undoable). Nothing to move: a short
 * note.
 */
export function RecheckInboxContainer({ onClose }: { onClose: () => void }) {
  const impact = useSaveImpact(undefined);
  const resort = useMutation('rulesResort');
  const [mail, setMail] = useState<MailMoves | undefined>();
  useEffect(() => {
    void runCommand('mail.recheck', { dryRun: true }).then((moves) =>
      setMail(moves ?? { toInbox: 0, fromInbox: 0 }),
    );
  }, []);
  const title = 'Re-check Inbox';
  if (impact === undefined || mail === undefined) {
    return (
      <ConfirmPresenter
        title={title}
        detail={`Checking the changes of the last ${PREVIEW_DAYS} days and your mail…`}
        onCancel={onClose}
      />
    );
  }
  const mailMoves = mailText(mail);
  if (impact === null && !mailMoves) {
    return (
      <ConfirmPresenter
        title={title}
        detail="Nothing to move: Inbox already matches your rules."
        cancelLabel="OK"
        onCancel={onClose}
      />
    );
  }
  // The keys inline: a dialog has room for them.
  const changes = impact
    ? `${saveImpactText(impact)}. ${saveImpactKeys(impact).split('\n').join('. ')}.`
    : '';
  return (
    <ConfirmPresenter
      title={title}
      detail={[changes, mailMoves && `${mailMoves}.`].filter(Boolean).join(' ')}
      confirmLabel="Apply"
      onConfirm={() => {
        if (impact) void resort.run({});
        if (mailMoves) void runCommand('mail.recheck', undefined);
        onClose();
      }}
      onCancel={onClose}
    />
  );
}

import type { Attachment } from '../../shared/data/models';
import { bindingLabel } from '../../shared/keymap';
import { runCommand } from '../hooks/useCommands';
import type { IssueComposer } from '../hooks/useIssueComposer';
import { usePlatform } from '../hooks/usePlatform';
import { IssueComposerPresenter } from '../presenters/IssueComposerPresenter';
import { RichTextEditor } from '../primitives';
import { richImageOf } from '../view-models/richImages';

/**
 * A comment box of an issue's Comments tab; `useIssueComposer` holds its
 * state. `reply`: the reply box open under a comment (it takes focus).
 */
export function IssueComposerContainer({
  issueKey,
  composer,
  attachments,
  reply,
}: {
  issueKey: string;
  composer: IssueComposer;
  attachments: Attachment[];
  reply?: boolean;
}) {
  const { platform, shortcutFor } = usePlatform();
  const box = reply ? composer.reply : composer;
  if (!box) return null;
  return (
    <IssueComposerPresenter
      kind={reply ? 'reply' : 'comment'}
      shortcut={bindingLabel('Mod+Enter', platform)}
      cancelShortcut={bindingLabel('Escape', platform)}
      editor={
        <RichTextEditor
          key={reply && composer.reply ? composer.reply.id : issueKey}
          label={reply ? 'Reply' : 'Comment'}
          variant="composer"
          autoFocus={reply}
          {...box.editor}
          imageOf={richImageOf(attachments)}
        />
      }
      empty={box.empty}
      onSend={box.send}
      onCancel={composer.reply && reply ? composer.reply.close : undefined}
      onAttach={() => void runCommand('comments.attachFile', { key: issueKey })}
      attachShortcut={shortcutFor('comments.attachFile')}
    />
  );
}

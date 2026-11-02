import type { Attachment } from '../../shared/data/models';
import { bindingLabel } from '../../shared/keymap';
import { runCommand } from '../hooks/useCommands';
import type { IssueComposer } from '../hooks/useIssueComposer';
import { usePlatform } from '../hooks/usePlatform';
import { IssueComposerPresenter } from '../presenters/IssueComposerPresenter';
import { RichTextEditor } from '../primitives';
import { richImageOf } from '../view-models/richImages';

/** The comment box under an issue's thread; `useIssueComposer` holds its state. */
export function IssueComposerContainer({
  issueKey,
  composer,
  attachments,
}: {
  issueKey: string;
  composer: IssueComposer;
  attachments: Attachment[];
}) {
  const { platform, shortcutFor } = usePlatform();
  return (
    <IssueComposerPresenter
      shortcut={bindingLabel('Mod+Enter', platform)}
      editor={
        <RichTextEditor
          key={issueKey}
          label="Comment"
          variant="composer"
          {...composer.editor}
          imageOf={richImageOf(attachments)}
        />
      }
      empty={composer.empty}
      onComment={composer.send}
      onAttach={() => void runCommand('comment.attachFile', { key: issueKey })}
      attachShortcut={shortcutFor('comment.attachFile')}
      resize={composer.height.handle}
      inputHeight={composer.height.size}
      inputRef={composer.inputRef}
    />
  );
}

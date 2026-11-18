import type { ReactNode } from 'react';
import type { Playbook } from '../../shared/playbooks';
import { runCommand } from '../hooks/useCommands';
import { keepDeleteInTextFields } from '../hooks/textFieldKeys';
import { usePlatform } from '../hooks/usePlatform';
import { usePlaybookEditor } from '../hooks/usePlaybookEditor';
import { useStore } from '../hooks/useStore';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EditorFooterPresenter } from '../presenters/EditorFooterPresenter';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { PlaybookFormPresenter } from '../presenters/PlaybookFormPresenter';
import { stepView } from '../view-models/playbooksPage';

/** One playbook's editor: the form over its draft, Save, Restore, Duplicate, Delete. */
export function PlaybookEditorPanelContainer({
  playbook,
  focusEditor,
  sideSwitch,
}: {
  playbook: Playbook;
  focusEditor: number;
  /** The side panel's switch, for the header. */
  sideSwitch: ReactNode;
}) {
  const { shortcutFor } = usePlatform();
  const playbooks = useStore('playbooks');
  const editor = usePlaybookEditor(playbook, focusEditor);
  const { draft, update } = editor;
  return (
    <DetailPanelLayout
      name="playbook-editor"
      onKeyDown={keepDeleteInTextFields}
      header={
        <EditorHeaderPresenter
          icon="play"
          title="Playbook"
          saved={editor.saved}
          sideSwitch={sideSwitch}
        />
      }
      body={
        <PlaybookFormPresenter
          name={draft.name}
          nameRef={editor.nameRef}
          onNameChange={(name) => update({ name }, true)}
          description={draft.description ?? ''}
          onDescriptionChange={(description) => update({ description }, true)}
          steps={draft.steps.map((step) => stepView(step, playbooks))}
          stepDrag={editor.stepDrag}
          onAddStep={editor.addStep}
          onKind={editor.changeKind}
          onOpenStep={editor.openStep}
          onRemoveStep={editor.removeStep}
          onTextChange={editor.setText}
        />
      }
      footer={
        <EditorFooterPresenter
          lead={{
            label: 'Delete',
            onClick: () => void runCommand('playbooks.delete', undefined),
          }}
          secondary={{
            label: 'Duplicate',
            shortcut: shortcutFor('playbooks.duplicate'),
            onClick: () => void runCommand('playbooks.duplicate', undefined),
          }}
          unsaved={editor.unsaved}
          saveShortcut={shortcutFor('playbooks.saveDraft')}
          onSave={editor.saveDraft}
          onRestore={editor.restore}
        />
      }
    />
  );
}

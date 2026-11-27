import {
  PLAYBOOK_TRIGGERS,
  TRIGGER_EVENTS,
  type Playbook,
} from '../../shared/playbooks';
import { runCommand } from '../hooks/useCommands';
import { keepDeleteInTextFields } from '../lib/textFieldKeys';
import { usePlatform } from '../hooks/usePlatform';
import { usePlaybookEditor } from '../hooks/usePlaybookEditor';
import { usePlaybookTriggers } from '../hooks/usePlaybookTriggers';
import { useStore } from '../hooks/useStore';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { PlaybookFormPresenter } from '../presenters/PlaybookFormPresenter';
import { stepView } from '../view-models/playbooksPage';

/** One playbook's editor: the form over its draft, Save, Restore, Duplicate, Delete. */
export function PlaybookEditorPanelContainer({
  playbook,
  focusEditor,
}: {
  playbook: Playbook;
  focusEditor: number;
}) {
  const { shortcutFor } = usePlatform();
  const playbooks = useStore('playbooks');
  const editor = usePlaybookEditor(playbook, focusEditor);
  const { draft, update } = editor;
  const triggers = usePlaybookTriggers(undefined);
  const offered = triggers.of(playbook.id);
  return (
    <DetailPanelLayout
      name="playbook-editor"
      onKeyDown={keepDeleteInTextFields}
      header={
        <EditorHeaderPresenter
          icon="play"
          title="Playbook"
          saved={editor.saved}
          lead={{
            label: 'Delete',
            icon: 'trash',
            shortcut: shortcutFor('automation.delete'),
            onClick: () =>
              void runCommand('automation.delete', { kind: 'playbook' }),
          }}
          secondary={{
            label: 'Duplicate',
            icon: 'copy',
            shortcut: shortcutFor('automation.duplicate'),
            onClick: () =>
              void runCommand('automation.duplicate', { kind: 'playbook' }),
          }}
          unsaved={editor.unsaved}
          saveShortcut={shortcutFor('automation.save')}
          onSave={editor.saveDraft}
          onRestore={editor.restore}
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
          triggers={PLAYBOOK_TRIGGERS.map((trigger) => ({
            id: trigger,
            label: TRIGGER_EVENTS[trigger],
            checked: offered.includes(trigger),
          }))}
          onToggleTrigger={(id) => {
            const trigger = PLAYBOOK_TRIGGERS.find((one) => one === id);
            if (trigger) triggers.toggle(trigger, playbook.id);
          }}
        />
      }
    />
  );
}

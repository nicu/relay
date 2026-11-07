import type { ReactNode } from 'react';
import {
  needsCodeEdit,
  scopeEdit,
  targetNote,
  toggledRead,
} from '../../shared/skill-edit';
import { targetLabel, type Skill } from '../../shared/skills';
import { runCommand } from '../hooks/useCommands';
import { keepDeleteInTextFields } from '../hooks/textFieldKeys';
import { usePlatform } from '../hooks/usePlatform';
import { useSkillEditor } from '../hooks/useSkillEditor';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EditorFooterPresenter } from '../presenters/EditorFooterPresenter';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { SkillFormPresenter } from '../presenters/SkillFormPresenter';
import { skillIcon } from '../view-models/conversationEntries';
import {
  SKILL_ICON_OPTIONS,
  SKILL_SCOPE_OPTIONS,
  skillReadViews,
} from '../view-models/skillsPage';

/** One skill's editor: the form over its draft, Save, Restore and Delete. */
export function SkillEditorPanelContainer({
  skill,
  focusEditor,
  sideSwitch,
}: {
  skill: Skill;
  focusEditor: number;
  /** The side panel's switch, for the header. */
  sideSwitch: ReactNode;
}) {
  const { shortcutFor } = usePlatform();
  const editor = useSkillEditor(skill, focusEditor);
  // A skill is no subject of a chat: nothing in particular.
  const { draft, update } = editor;
  return (
    <DetailPanelLayout
      name="skill-editor"
      onKeyDown={keepDeleteInTextFields}
      header={
        <EditorHeaderPresenter
          icon="sparkle"
          title="Skill"
          saved={editor.saved}
          sideSwitch={sideSwitch}
        />
      }
      body={
        <SkillFormPresenter
          name={draft.name}
          nameRef={editor.nameRef}
          onNameChange={(name) => update({ name }, true)}
          icon={skillIcon(draft.icon)}
          icons={SKILL_ICON_OPTIONS}
          onIconChange={(icon) => update({ icon })}
          scope={draft.scope}
          scopes={SKILL_SCOPE_OPTIONS}
          onScopeChange={(scope) => update(scopeEdit(scope))}
          prompt={draft.prompt}
          onPromptChange={(prompt) => update({ prompt }, true)}
          reads={skillReadViews(draft.reads)}
          onReadToggle={(read) =>
            update({ reads: toggledRead(draft.reads, read) })
          }
          needsCode={
            draft.scope === 'issue'
              ? {
                  checked: draft.needsCode === true,
                  onChange: (checked) =>
                    update(needsCodeEdit(draft.reads, checked)),
                }
              : undefined
          }
          target={targetLabel(draft.target)}
          targetNote={targetNote(draft)}
          targetOpen={editor.targetOpen}
          targetButtonRef={editor.targetButtonRef}
          onOpenTarget={editor.openTarget}
        />
      }
      footer={
        <EditorFooterPresenter
          lead={{
            label: 'Delete',
            onClick: () => void runCommand('skills.delete', undefined),
          }}
          secondary={{
            label: 'Duplicate',
            shortcut: shortcutFor('skills.duplicate'),
            onClick: () => void runCommand('skills.duplicate', undefined),
          }}
          unsaved={editor.unsaved}
          saveShortcut={shortcutFor('skills.save')}
          onSave={editor.saveDraft}
          onRestore={editor.restore}
        />
      }
    />
  );
}

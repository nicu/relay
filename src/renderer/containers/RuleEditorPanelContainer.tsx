import type { RuleEntry } from '../../shared/data/rules';
import { saveImpactKeys, saveImpactText } from '../../shared/rules/text';
import { runCommand } from '../hooks/useCommands';
import { keepDeleteInTextFields } from '../lib/textFieldKeys';
import { usePlatform } from '../hooks/usePlatform';
import { useRuleEditor } from '../hooks/useRuleEditor';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { SaveImpactPresenter } from '../presenters/SaveImpactPresenter';
import { RuleFormContainer } from './RuleFormContainer';

/** One rule's editor: the form over its draft, Save, Restore and Delete on its toolbar. */
export function RuleEditorPanelContainer({
  entry,
  all,
  focusEditor,
}: {
  entry: RuleEntry;
  all: RuleEntry[];
  focusEditor: number;
}) {
  const { shortcutFor } = usePlatform();
  const editor = useRuleEditor(entry, all);
  const { draft, impact } = editor;
  return (
    <DetailPanelLayout
      name="rule-editor"
      onKeyDown={keepDeleteInTextFields}
      header={
        <EditorHeaderPresenter
          icon="rule"
          title="Rule"
          saved={editor.saved}
          lead={
            draft.builtIn
              ? { label: 'Reset to default', onClick: editor.resetToDefault }
              : {
                  label: 'Delete',
                  icon: 'trash',
                  shortcut: shortcutFor('automation.delete'),
                  onClick: () =>
                    void runCommand('automation.delete', { kind: 'rule' }),
                }
          }
          unsaved={editor.unsaved}
          saveShortcut={shortcutFor('automation.save')}
          onSave={editor.saveDraft}
          onRestore={editor.restore}
          question={
            impact && (
              <SaveImpactPresenter
                text={saveImpactText(impact)}
                keys={saveImpactKeys(impact)}
                apply={{ checked: editor.apply, onChange: editor.setApply }}
              />
            )
          }
        />
      }
      body={
        <RuleFormContainer
          rule={draft}
          all={all}
          focusName={focusEditor}
          onChange={editor.update}
        />
      }
    />
  );
}

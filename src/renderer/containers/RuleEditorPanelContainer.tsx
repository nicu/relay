import type { ReactNode } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import { saveImpactKeys, saveImpactText } from '../../shared/rules/text';
import { useAskAssistant } from '../hooks/useAskAssistant';
import { runCommand } from '../hooks/useCommands';
import { keepDeleteInTextFields } from '../hooks/textFieldKeys';
import { usePlatform } from '../hooks/usePlatform';
import { useRuleEditor } from '../hooks/useRuleEditor';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EditorFooterPresenter } from '../presenters/EditorFooterPresenter';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { SaveImpactPresenter } from '../presenters/SaveImpactPresenter';
import { RuleFormContainer } from './RuleFormContainer';

/** One rule's editor: the form over its draft, Save, Restore and Delete. */
export function RuleEditorPanelContainer({
  entry,
  all,
  focusEditor,
  sideSwitch,
}: {
  entry: RuleEntry;
  all: RuleEntry[];
  focusEditor: number;
  /** The side panel's switch, for the header. */
  sideSwitch: ReactNode;
}) {
  const { shortcutFor } = usePlatform();
  const editor = useRuleEditor(entry, all);
  const assistant = useAskAssistant(`rule:${entry.rule.id}`);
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
          sideSwitch={sideSwitch}
          assistant={assistant}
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
      footer={
        <EditorFooterPresenter
          lead={
            draft.builtIn
              ? { label: 'Reset to default', onClick: editor.resetToDefault }
              : {
                  label: 'Delete',
                  onClick: () => void runCommand('rules.delete', undefined),
                }
          }
          unsaved={editor.unsaved}
          saveShortcut={shortcutFor('rules.save')}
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
    />
  );
}

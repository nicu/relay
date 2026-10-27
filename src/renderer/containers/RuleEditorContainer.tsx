import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import type { Rule } from '../../shared/rules/model';
import { saveImpactKeys, saveImpactText } from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { useSaveImpact } from '../data/useSaveImpact';
import { ruleScope } from '../hooks/useAssistantSide';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useLocalUndo } from '../hooks/useLocalUndo';
import { keepDeleteInTextFields } from '../hooks/textFieldKeys';
import {
  clearRuleDraft,
  editRuleDraft,
  ruleDraft,
  stepRuleDraft,
  useRuleDrafts,
} from '../hooks/useRuleDrafts';
import { usePlatform } from '../hooks/usePlatform';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { EditorFooterPresenter } from '../presenters/EditorFooterPresenter';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { SaveImpactPresenter } from '../presenters/SaveImpactPresenter';
import { answeredAtSave } from '../hooks/useRulesListQuestion';
import { useRulesCursor } from '../hooks/useRulesCursor';
import { RuleFormContainer } from './RuleFormContainer';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { Loader } from '../primitives';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

const SAVED_FLASH = 1500;

/**
 * The right panel on the Rules page: the open rule's editor, under the
 * side panel's switch (`Rule · ✦ Assistant`, docs/ui-structure.md ›
 * Switched side panels); the Assistant side is the rule's chats.
 */
export function RuleEditorContainer() {
  const cursor = useRulesCursor();
  const rules = useRules();
  const all = rules.data?.rules;
  const entry = all?.find((e) => e.rule.id === cursor.current);
  const phase = useLoaderVisible(rules.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  if (!all || !entry) {
    return (
      <MessagePresenter
        title="No rule open"
        detail="Pick a rule in the list, or start a new one."
      />
    );
  }
  return (
    <SidePanelSwitchContainer
      firstLabel="Rule"
      scope={ruleScope(entry.rule.id)}
      // Another rule opened: its editor, not the Assistant.
      reset={entry.rule.id}
      details={(sideSwitch) => (
        <RuleEditor
          key={entry.rule.id}
          entry={entry}
          all={all}
          focusEditor={cursor.focusEditor}
          sideSwitch={sideSwitch}
        />
      )}
    />
  );
}

function RuleEditor({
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
  const save = useMutation('ruleSave');
  const reset = useMutation('ruleReset');

  // ── Draft: edits stay unsaved until Save; Restore drops them ────────
  // ⌘Z / ⇧⌘Z step through the edits first (useLocalUndo); once saved or
  // restored, they reach the app's stack (where Save is a step).
  useRuleDrafts();
  const id = entry.rule.id;
  const unsaved = ruleDraft(entry.rule);
  const draft = unsaved ?? entry.rule;
  const [saved, setSaved] = useState(false);
  const flash = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (flash.current) clearTimeout(flash.current);
    },
    [],
  );

  // The stored-changes question: the whole list with the draft in its place.
  const edited = useMemo(
    () =>
      unsaved ? all.map((e) => (e.rule.id === id ? unsaved : e.rule)) : null,
    [all, id, unsaved],
  );
  const impact = useSaveImpact(edited);
  const [apply, setApply] = useState(false);

  const update = (next: Rule, typing = false) =>
    editRuleDraft(id, next, typing);
  useLocalUndo((which) => stepRuleDraft(id, which));
  const saveDraft = () => {
    if (!unsaved) return;
    // Asked here: the Rules page doesn't ask again for this change.
    answeredAtSave(id);
    void save.run({ rule: unsaved, apply: apply && !!impact }).then(() => {
      clearRuleDraft(id);
      setApply(false);
      setSaved(true);
      if (flash.current) clearTimeout(flash.current);
      flash.current = setTimeout(() => setSaved(false), SAVED_FLASH);
    });
  };
  const restore = () => {
    clearRuleDraft(id);
    setApply(false);
  };
  useCommandHandler('rules.save', saveDraft);
  useCommandHandler('rules.restore', restore);

  return (
    <DetailPanelLayout
      name="rule-editor"
      onKeyDown={keepDeleteInTextFields}
      header={
        <EditorHeaderPresenter
          icon="rule"
          title="Rule"
          saved={saved}
          sideSwitch={sideSwitch}
        />
      }
      body={
        <RuleFormContainer
          rule={draft}
          all={all}
          focusName={focusEditor}
          onChange={update}
        />
      }
      footer={
        <EditorFooterPresenter
          lead={
            draft.builtIn
              ? {
                  label: 'Reset to default',
                  onClick: () => void reset.run({ id: draft.id }),
                }
              : {
                  label: 'Delete',
                  onClick: () => void runCommand('rules.delete', undefined),
                }
          }
          unsaved={!!unsaved}
          saveShortcut={shortcutFor('rules.save')}
          onSave={saveDraft}
          onRestore={restore}
          question={
            impact && (
              <SaveImpactPresenter
                text={saveImpactText(impact)}
                keys={saveImpactKeys(impact)}
                apply={{ checked: apply, onChange: setApply }}
              />
            )
          }
        />
      }
    />
  );
}

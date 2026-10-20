import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import type { Rule } from '../../shared/rules/model';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useLocalUndo } from '../hooks/useLocalUndo';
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
import { useRulesCursor } from '../hooks/useRulesCursor';
import { RuleFormContainer } from './RuleFormContainer';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { Loader } from '../primitives';

const SAVED_FLASH = 1500;

/** The right panel on Flow → Rules: the open rule's editor. */
export function RuleEditorContainer() {
  const [cursor] = useRulesCursor();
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
    <RuleEditor
      key={entry.rule.id}
      entry={entry}
      all={all}
      focusEditor={cursor.focusEditor}
    />
  );
}

function RuleEditor({
  entry,
  all,
  focusEditor,
}: {
  entry: RuleEntry;
  all: RuleEntry[];
  focusEditor: number;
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

  const update = (next: Rule, typing = false) =>
    editRuleDraft(id, next, typing);
  useLocalUndo((which) => stepRuleDraft(id, which));
  const saveDraft = () => {
    if (!unsaved) return;
    // The rule's own option says whether saving re-decides stored events.
    const apply = unsaved.options.applyToExisting;
    void save.run({ rule: unsaved, apply }).then(() => {
      clearRuleDraft(id);
      setSaved(true);
      if (flash.current) clearTimeout(flash.current);
      flash.current = setTimeout(() => setSaved(false), SAVED_FLASH);
    });
  };
  const restore = () => clearRuleDraft(id);
  useCommandHandler('rules.save', saveDraft);
  useCommandHandler('rules.restore', restore);

  // ⌘⌫ in a text field deletes text, not the rule.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const editing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
    if (
      editing &&
      (event.metaKey || event.ctrlKey) &&
      event.key === 'Backspace'
    ) {
      event.stopPropagation();
    }
  };
  return (
    <DetailPanelLayout
      name="rule-editor"
      onKeyDown={onKeyDown}
      header={<EditorHeaderPresenter icon="rule" title="Rule" saved={saved} />}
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
          secondary={{
            label: 'Dry run',
            shortcut: shortcutFor('rules.dryRunAll'),
            onClick: () => void runCommand('rules.dryRun', undefined),
          }}
          unsaved={!!unsaved}
          saveShortcut={shortcutFor('rules.save')}
          onSave={saveDraft}
          onRestore={restore}
        />
      }
    />
  );
}

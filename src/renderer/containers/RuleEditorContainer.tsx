import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import type { Rule } from '../../shared/rules/model';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { RuleEditorLayout } from '../layouts/RuleEditorLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { RuleEditorFooterPresenter } from '../presenters/RuleEditorFooterPresenter';
import { RuleEditorHeaderPresenter } from '../presenters/RuleEditorHeaderPresenter';
import { useRulesCursor } from '../hooks/useRulesCursor';
import { RuleFormContainer } from './RuleFormContainer';

/** Text fields save after this pause; everything else saves at once. */
const TYPING_DELAY = 500;
const SAVED_FLASH = 1500;

/** The right panel on Flow → Rules: the open rule's editor. */
export function RuleEditorContainer() {
  const [cursor] = useRulesCursor();
  const rules = useRules();
  const all = rules.data?.rules;
  const entry = all?.find((e) => e.rule.id === cursor.current);
  if (!all || !entry) {
    return (
      <MessagePresenter
        title={rules.status === 'loading' ? 'Loading…' : 'No rule open'}
        detail={
          rules.status === 'loading'
            ? undefined
            : 'Pick a rule in the list, or start a new one.'
        }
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
  const save = useMutation('ruleSave', { undoable: false });
  const reset = useMutation('ruleReset');

  // ── Draft and autosave ───────────────────────────────────────────────
  const [draft, setDraft] = useState(entry.rule);
  const draftRef = useRef(draft);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save.run);
  saveRef.current = save.run;
  const [saved, setSaved] = useState(false);
  const flash = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commit = useCallback(() => {
    timer.current = null;
    void saveRef.current({ rule: draftRef.current }).then(() => {
      if (timer.current) return;
      setSaved(true);
      if (flash.current) clearTimeout(flash.current);
      flash.current = setTimeout(() => setSaved(false), SAVED_FLASH);
    });
  }, []);

  const update = (next: Rule, typing = false) => {
    draftRef.current = next;
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(commit, typing ? TYPING_DELAY : 0);
  };

  // Changes from elsewhere (the list's switch, Reset, another window).
  const serverRule = JSON.stringify(entry.rule);
  useEffect(() => {
    if (timer.current) return;
    draftRef.current = entry.rule;
    setDraft(entry.rule);
  }, [serverRule]);

  // Leaving the rule saves what is still waiting.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        commit();
      }
      if (flash.current) clearTimeout(flash.current);
    },
    [commit],
  );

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
    <RuleEditorLayout
      onKeyDown={onKeyDown}
      header={<RuleEditorHeaderPresenter saved={saved} />}
      body={
        <RuleFormContainer
          rule={draft}
          all={all}
          focusName={focusEditor}
          onChange={update}
        />
      }
      footer={
        <RuleEditorFooterPresenter
          shortcut={shortcutFor('rules.dryRunAll')}
          builtIn={!!draft.builtIn}
          onDryRun={() => void runCommand('rules.dryRun', undefined)}
          onDelete={() => void runCommand('rules.delete', undefined)}
          onReset={() => void reset.run({ id: draft.id })}
        />
      }
    />
  );
}

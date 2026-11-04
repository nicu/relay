import { useRules } from '../data/useRules';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useRulesCursor } from '../hooks/useRulesCursor';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { RuleEditorPanelContainer } from './RuleEditorPanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * The right panel on the Rules page: the open rule's editor; the window's
 * chat docked under it is about the rule (`pageScope`).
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
      reset={entry.rule.id}
      details={(sideSwitch) => (
        <RuleEditorPanelContainer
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

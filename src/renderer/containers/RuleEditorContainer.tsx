import { useRules } from '../data/useRules';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useRulesCursor } from '../hooks/useRulesCursor';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { Loader } from '../primitives';
import { RuleEditorPanelContainer } from './RuleEditorPanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * The right panel on the Rules page: the open rule's editor; its toolbar's
 * ✦ starts the window's chat about the rule.
 */
export function RuleEditorContainer() {
  const cursor = useRulesCursor();
  const rules = useRules();
  const all = rules.data?.rules;
  const entry = all?.find((e) => e.rule.id === cursor.current);
  const phase = useLoaderVisible(rules.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' ? (
      <Loader size="panel" label="Loading rule…" />
    ) : null;
  }
  if (!all || !entry) {
    // Nothing open: the empty panel, under the editor's own header row.
    return (
      <SidePanelSwitchContainer
        firstLabel="Rule"
        details={(sideSwitch) => (
          <EmptyPanelPresenter kind="rule" sideSwitch={sideSwitch} />
        )}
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

import { useMemo } from 'react';
import { saveImpactKeys, saveImpactText } from '../../shared/rules/text';
import { useRules } from '../data/useRules';
import { useRulesListQuestion } from '../hooks/useRulesListQuestion';
import { SaveImpactPresenter } from '../presenters/SaveImpactPresenter';

/**
 * The Rules page footer strip's stored-changes question after a list action
 * (toggle, delete, reorder, import): Apply re-checks Inbox (undoable).
 */
export function RulesListQuestionContainer() {
  const rules = useRules();
  const list = useMemo(
    () => rules.data?.rules.map((entry) => entry.rule),
    [rules.data],
  );
  const question = useRulesListQuestion(list);
  if (!question) return null;
  return (
    <SaveImpactPresenter
      text={saveImpactText(question.impact)}
      keys={saveImpactKeys(question.impact)}
      onApply={question.apply}
      onDismiss={question.dismiss}
    />
  );
}

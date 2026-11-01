import { Note } from '../primitives';
import { RuleEditorSectionPresenter } from './RuleEditorSectionPresenter';

/** One heads-up: its sentence, its tone, and a link (open the other rule, or a fix). */
export interface HeadsUpView {
  key: string;
  tone: 'warning' | 'info';
  text: string;
  action?: { label: string; onClick: () => void };
}

/**
 * The rule editor's Heads-up (docs/rules.md › Heads-up), last under the
 * rule: a line each for what's worth knowing about it among the other
 * rules. Nothing at all when there's nothing to say.
 */
export function RuleHeadsUpPresenter({ items }: { items: HeadsUpView[] }) {
  if (items.length === 0) return null;
  return (
    <RuleEditorSectionPresenter title="Heads-up">
      {items.map((item) => (
        <Note
          testId={{ id: 'rule-heads-up', 'data-heads-up-key': item.key }}
          key={item.key}
          icon={item.tone}
          action={item.action}
        >
          {item.text}
        </Note>
      ))}
    </RuleEditorSectionPresenter>
  );
}

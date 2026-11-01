import type { DragEvent } from 'react';
import type { RuleToken as RuleTokenData } from '../../shared/rules/text';
import { RuleRow, RuleSentence, RuleToken, Switch } from '../primitives';
import styles from './RuleRowPresenter.module.css';

interface RuleRowPresenterProps {
  name: string;
  tokens: RuleTokenData[];
  enabled: boolean;
  /** The switch's name: "Daily digest: on". */
  switchLabel: string;
  onToggle: () => void;
  selected: boolean;
  focused: boolean;
  dragging: boolean;
  drop: 'before' | 'after' | null;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}

/** Switch · the rule as a sentence (which opens with when it runs). */
export function RuleRowPresenter({
  name,
  tokens,
  enabled,
  switchLabel,
  onToggle,
  ...row
}: RuleRowPresenterProps) {
  return (
    <RuleRow
      testId={{ id: 'rule-row', 'data-rule-name': name }}
      {...row}
      lead={
        <span onMouseDown={(event) => event.stopPropagation()}>
          <Switch
            testId="rule-row-enabled"
            checked={enabled}
            label={switchLabel}
            onChange={onToggle}
          />
        </span>
      }
      main={
        <span className={styles.sentence}>
          <RuleSentence testId="rule-row-sentence" dim={!enabled}>
            {tokens.map((token, index) => (
              <RuleToken key={index} kind={token.kind}>
                {token.text}
              </RuleToken>
            ))}
          </RuleSentence>
        </span>
      }
    />
  );
}

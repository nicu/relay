import type { DragEvent } from 'react';
import type { RuleToken as RuleTokenData } from '../../shared/rules/text';
import {
  RuleRow,
  RuleSentence,
  RuleTag,
  RuleToken,
  Switch,
} from '../primitives';
import styles from './RuleRowPresenter.module.css';

interface RuleRowPresenterProps {
  name: string;
  tokens: RuleTokenData[];
  enabled: boolean;
  onToggle: () => void;
  /** When it runs: "on change", "weekdays 9:00". */
  when: string;
  builtIn: boolean;
  hits: number;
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

/**
 * Switch · the rule as a sentence · when it runs · `12× · 30d`. On a narrow
 * list the tags wrap under the sentence instead of squeezing it.
 */
export function RuleRowPresenter({
  name,
  tokens,
  enabled,
  onToggle,
  when,
  builtIn,
  hits,
  ...row
}: RuleRowPresenterProps) {
  return (
    <RuleRow {...row}>
      <span onMouseDown={(event) => event.stopPropagation()}>
        <Switch
          checked={enabled}
          label={`${name}: ${enabled ? 'on' : 'off'}`}
          onChange={onToggle}
        />
      </span>
      <span className={styles.body}>
        <span className={styles.sentence}>
          <RuleSentence dim={!enabled}>
            {tokens.map((token, index) => (
              <RuleToken key={index} kind={token.kind}>
                {token.text}
              </RuleToken>
            ))}
          </RuleSentence>
        </span>
        <span className={styles.tags}>
          {builtIn && <RuleTag>default</RuleTag>}
          <RuleTag>{when}</RuleTag>
          <RuleTag variant="count">{`${hits}× · 30d`}</RuleTag>
        </span>
      </span>
    </RuleRow>
  );
}

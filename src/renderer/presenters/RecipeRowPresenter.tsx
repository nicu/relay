import type { DragEvent } from 'react';
import { Icon, RuleRow, RuleTag, Text, type IconName } from '../primitives';
import styles from './RecipeRowPresenter.module.css';

interface RecipeRowPresenterProps {
  name: string;
  icon: IconName;
  /** What it reads: "The issue, Comments, Code". */
  reads: string;
  /** Where its result goes: "Comment draft", "Testing instructions". */
  target: string;
  /** "One issue" or "General". */
  scope: string;
  builtIn: boolean;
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
 * Icon · name over what it reads · where it goes · scope · `default`, in
 * Flow's rule row. On a narrow list the tags wrap under the name.
 */
export function RecipeRowPresenter({
  name,
  icon,
  reads,
  target,
  scope,
  builtIn,
  ...row
}: RecipeRowPresenterProps) {
  return (
    <RuleRow {...row}>
      <Icon name={icon} size="row" />
      <span className={styles.body}>
        <span className={styles.text}>
          <Text variant="rowTitle" truncate>
            {name}
          </Text>
          <Text variant="detailMuted" truncate>
            {reads}
          </Text>
        </span>
        <span className={styles.tags}>
          {builtIn && <RuleTag>default</RuleTag>}
          <RuleTag>{scope}</RuleTag>
          <RuleTag>{`→ ${target}`}</RuleTag>
        </span>
      </span>
    </RuleRow>
  );
}

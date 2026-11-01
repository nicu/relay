import type { DragEvent } from 'react';
import { Icon, RuleRow, RuleTag, Text, type IconName } from '../primitives';
import styles from './RecipeRowPresenter.module.css';

interface RecipeRowPresenterProps {
  name: string;
  icon: IconName;
  /** What it reads: "The issue, Comments, Code". */
  reads: string;
  /** Where its result goes: "→ Comment draft", "→ Testing instructions". */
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
 * The Rules page's rule row. On a narrow list the tags wrap under the name.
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
    <RuleRow
      {...row}
      testId={{ id: 'recipe-row', 'data-recipe-name': name }}
      lead={<Icon name={icon} size="row" />}
      main={
        <span className={styles.text}>
          <Text testId="recipe-row-name" variant="rowTitle" truncate>
            {name}
          </Text>
          <Text testId="recipe-row-reads" variant="detailMuted" truncate>
            {reads}
          </Text>
        </span>
      }
      tags={
        <>
          {builtIn && <RuleTag testId="recipe-row-default">default</RuleTag>}
          <RuleTag testId="recipe-row-scope">{scope}</RuleTag>
          <RuleTag testId="recipe-row-target">{target}</RuleTag>
        </>
      }
    />
  );
}

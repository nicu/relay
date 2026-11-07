import type { DragEvent } from 'react';
import { Icon, RuleRow, RuleTag, Text, type IconName } from '../primitives';
import styles from './SkillRowPresenter.module.css';

interface SkillRowPresenterProps {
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
export function SkillRowPresenter({
  name,
  icon,
  reads,
  target,
  scope,
  builtIn,
  ...row
}: SkillRowPresenterProps) {
  return (
    <RuleRow
      {...row}
      testId={{ id: 'skill-row', 'data-skill-name': name }}
      lead={<Icon name={icon} size="row" />}
      main={
        <span className={styles.text}>
          <Text testId="skill-row-name" variant="rowTitle" truncate>
            {name}
          </Text>
          <Text testId="skill-row-reads" variant="detailMuted" truncate>
            {reads}
          </Text>
        </span>
      }
      tags={
        <>
          {builtIn && <RuleTag testId="skill-row-default">default</RuleTag>}
          <RuleTag testId="skill-row-scope">{scope}</RuleTag>
          <RuleTag testId="skill-row-target">{target}</RuleTag>
        </>
      }
    />
  );
}

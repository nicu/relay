import type { DragEvent } from 'react';
import { Icon, RuleRow, Tag, Text, type IconName } from '../primitives';
import styles from './SkillRowPresenter.module.css';

interface SkillRowPresenterProps {
  name: string;
  icon: IconName;
  /** What it's asked, as plain text: its instructions' start. */
  detail: string;
  /** Where its result goes ("→ Comment draft"); none for a note. */
  target?: string;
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
 * Icon · name over what it's asked · where it goes, in the Rules page's
 * rule row. On a narrow list the tag wraps under the name.
 */
export function SkillRowPresenter({
  name,
  icon,
  detail,
  target,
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
          <Text testId="skill-row-detail" variant="detailMuted" truncate>
            {detail}
          </Text>
        </span>
      }
      tags={target && <Tag testId="skill-row-target">{target}</Tag>}
    />
  );
}

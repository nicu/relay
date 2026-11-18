import type { DragEvent } from 'react';
import { Icon, RuleRow, RuleTag, Text } from '../primitives';
import styles from './PlaybookRowPresenter.module.css';

interface PlaybookRowPresenterProps {
  name: string;
  /** Its description, else its first steps. */
  detail: string;
  /** `3 steps`. */
  steps: string;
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

/** A playbook in the Playbooks page's list, as a skill's row: name over what it does. */
export function PlaybookRowPresenter({
  name,
  detail,
  steps,
  ...row
}: PlaybookRowPresenterProps) {
  return (
    <RuleRow
      {...row}
      testId={{ id: 'playbook-row', 'data-playbook-name': name }}
      lead={<Icon name="play" size="row" />}
      main={
        <span className={styles.text}>
          <Text testId="playbook-row-name" variant="rowTitle" truncate>
            {name}
          </Text>
          <Text testId="playbook-row-detail" variant="detailMuted" truncate>
            {detail}
          </Text>
        </span>
      }
      tags={<RuleTag testId="playbook-row-steps">{steps}</RuleTag>}
    />
  );
}

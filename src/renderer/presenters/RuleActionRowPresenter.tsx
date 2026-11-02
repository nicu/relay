import type { DragEvent, MouseEvent, ReactNode } from 'react';
import {
  FragPart,
  FragRemove,
  FragRow,
  RuleActionIcon,
  type IconName,
  type RuleActionTone,
} from '../primitives';
import styles from './RuleActionRowPresenter.module.css';

interface RuleActionRowPresenterProps {
  icon: IconName;
  tone: RuleActionTone;
  label: string;
  summary: string;
  open: boolean;
  onKind: (event: MouseEvent<HTMLElement>) => void;
  onOpen: (event: MouseEvent<HTMLElement>) => void;
  onRemove: () => void;
  /** A drag would drop another action above this one. */
  dropBefore: boolean;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  popover?: ReactNode;
}

/** `[icon] Action ⌄ | summary ×`, dragged to reorder. */
export function RuleActionRowPresenter({
  icon,
  tone,
  label,
  summary,
  open,
  onKind,
  onOpen,
  onRemove,
  dropBefore,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  popover,
}: RuleActionRowPresenterProps) {
  return (
    <div
      className={styles.anchor}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <FragRow
        testId={{ id: 'rule-action-row', 'data-action': label }}
        label={label}
        dropBefore={dropBefore}
      >
        <FragPart testId="rule-action-row-kind" chevron onClick={onKind}>
          <span className={styles.row}>
            <RuleActionIcon tone={tone} icon={icon} />
            {label}
          </span>
        </FragPart>
        <FragPart
          testId="rule-action-row-summary"
          variant="grow"
          expanded={open}
          onClick={onOpen}
        >
          {summary}
        </FragPart>
        <FragRemove
          testId="rule-action-row-remove"
          label={`Remove ${label}`}
          onClick={onRemove}
        />
      </FragRow>
      {popover}
    </div>
  );
}

import type { MouseEvent, ReactNode } from 'react';
import { FragPart, FragRemove, FragRow, PopoverBelow } from '../primitives';
import styles from './RuleGroupRowPresenter.module.css';

/** A group as one row: `Any of ⌄ | Assignee is me · Reporter is me ×`. */
export function RuleGroupRowPresenter({
  match,
  summary,
  open,
  onMatch,
  onOpen,
  onRemove,
  popover,
}: {
  match: string;
  summary: string;
  open: boolean;
  onMatch: (event: MouseEvent<HTMLElement>) => void;
  onOpen: (event: MouseEvent<HTMLElement>) => void;
  onRemove: () => void;
  popover?: ReactNode;
}) {
  return (
    <div className={styles.anchor}>
      <FragRow label={match}>
        <FragPart variant="muted" chevron onClick={onMatch}>
          {match}
        </FragPart>
        <FragPart
          variant={summary ? 'grow' : 'placeholder'}
          expanded={open}
          onClick={onOpen}
        >
          {summary || 'Add conditions'}
        </FragPart>
        <FragRemove label="Remove group" onClick={onRemove} />
      </FragRow>
      {popover && <PopoverBelow>{popover}</PopoverBelow>}
    </div>
  );
}

import type { MouseEvent, ReactNode } from 'react';
import { FragPart, FragRemove, FragRow } from '../primitives';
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
      <FragRow testId="rule-group-row" label={match}>
        <FragPart
          testId="rule-group-row-match"
          variant="muted"
          chevron
          onClick={onMatch}
        >
          {match}
        </FragPart>
        <FragPart
          testId="rule-group-row-conditions"
          variant={summary ? 'grow' : 'placeholder'}
          expanded={open}
          onClick={onOpen}
        >
          {summary || 'Add conditions'}
        </FragPart>
        <FragRemove
          testId="rule-group-row-remove"
          label="Remove group"
          onClick={onRemove}
        />
      </FragRow>
      {popover}
    </div>
  );
}

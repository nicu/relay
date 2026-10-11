import type { MouseEvent, ReactNode } from 'react';
import { FragPart, FragRow, Segmented } from '../primitives';
import type { RuleSubject } from '../../shared/rules/model';
import styles from './RuleEditor.module.css';

const SUBJECTS = [
  { value: 'issue' as const, label: 'Issue' },
  { value: 'day' as const, label: 'Workday' },
];

/** `Runs | On change, after sync ⌄`, and what the rule looks at. */
export function RuleWhenPresenter({
  triggers,
  open,
  onOpen,
  subject,
  onSubjectChange,
  popover,
}: {
  triggers: string;
  open: boolean;
  onOpen: (event: MouseEvent<HTMLElement>) => void;
  subject: RuleSubject;
  onSubjectChange: (subject: RuleSubject) => void;
  popover?: ReactNode;
}) {
  return (
    <div className={styles.stack}>
      <div className={styles.anchor}>
        <FragRow label="When it runs">
          <FragPart variant="muted" onClick={onOpen}>
            Runs
          </FragPart>
          <FragPart variant="grow" chevron expanded={open} onClick={onOpen}>
            {triggers}
          </FragPart>
        </FragRow>
        {popover && <div className={styles.pop}>{popover}</div>}
      </div>
      <Segmented
        variant="labels"
        fill
        label="Looks at"
        options={SUBJECTS}
        value={subject}
        onChange={onSubjectChange}
      />
    </div>
  );
}

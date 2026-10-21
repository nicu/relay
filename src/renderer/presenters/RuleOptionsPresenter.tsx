import type { MouseEvent } from 'react';
import type { RuleOptions } from '../../shared/rules/model';
import { Checkbox, FragInput, FragPart, FragRow } from '../primitives';
import styles from './RuleOptionsPresenter.module.css';

const LABELS: Record<keyof RuleOptions, string> = {
  askBeforeJira: 'Ask before changing Jira',
  stopOnMatch: 'Stop other rules on match',
  applyToExisting: 'Also apply to existing events',
};

/** The Ends row: `Ends | Never ⌄`, and the day when it ends on a date. */
export interface RuleEndsView {
  text: string;
  onOpen: (event: MouseEvent<HTMLElement>) => void;
  /** Set when it ends on a date: the ISO day. */
  date?: { value: string; onChange: (value: string) => void };
}

/**
 * The option checkboxes ("Ask before changing Jira" only for Jira actions),
 * then when the rule ends.
 */
export function RuleOptionsPresenter({
  options,
  changesJira,
  onChange,
  ends,
}: {
  options: RuleOptions;
  /** The rule has a Jira action; otherwise asking doesn't apply. */
  changesJira: boolean;
  onChange: (options: RuleOptions) => void;
  ends: RuleEndsView;
}) {
  return (
    <div className={styles.checks}>
      {(Object.keys(LABELS) as (keyof RuleOptions)[]).map((key) => {
        const off = key === 'askBeforeJira' && !changesJira;
        return (
          <Checkbox
            key={key}
            checked={options[key]}
            disabled={off}
            title={off ? 'Only for rules that change Jira' : undefined}
            onChange={(checked) => onChange({ ...options, [key]: checked })}
          >
            {LABELS[key]}
          </Checkbox>
        );
      })}
      <FragRow label="Ends">
        <FragPart variant="muted" onClick={ends.onOpen}>
          Ends
        </FragPart>
        <FragPart
          variant={ends.date ? 'plain' : 'grow'}
          chevron
          onClick={ends.onOpen}
        >
          {ends.text}
        </FragPart>
        {ends.date && (
          <FragInput
            label="End date"
            type="date"
            value={ends.date.value}
            onChange={ends.date.onChange}
          />
        )}
      </FragRow>
    </div>
  );
}

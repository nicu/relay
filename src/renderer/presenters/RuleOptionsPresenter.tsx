import type { RuleOptions } from '../../shared/rules/model';
import { Checkbox } from '../primitives';
import styles from './RuleOptionsPresenter.module.css';

const LABELS: Record<keyof RuleOptions, string> = {
  askBeforeJira: 'Ask before changing Jira',
  stopOnMatch: 'Stop other rules on match',
  applyToExisting: 'Also apply to existing events',
};

/** The option checkboxes; "Ask before changing Jira" only for Jira actions. */
export function RuleOptionsPresenter({
  options,
  changesJira,
  onChange,
}: {
  options: RuleOptions;
  /** The rule has a Jira action; otherwise asking doesn't apply. */
  changesJira: boolean;
  onChange: (options: RuleOptions) => void;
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
    </div>
  );
}

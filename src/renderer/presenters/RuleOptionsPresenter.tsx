import type { RuleOptions } from '../../shared/rules/model';
import { Checkbox } from '../primitives';
import styles from './RuleEditor.module.css';

const LABELS: Record<keyof RuleOptions, string> = {
  askBeforeJira: 'Ask before changing Jira',
  oncePerIssuePerEvent: 'Once per issue per event',
  stopOnMatch: 'Stop other rules on match',
};

/** The three option checkboxes. */
export function RuleOptionsPresenter({
  options,
  onChange,
}: {
  options: RuleOptions;
  onChange: (options: RuleOptions) => void;
}) {
  return (
    <div className={styles.checks}>
      {(Object.keys(LABELS) as (keyof RuleOptions)[]).map((key) => (
        <Checkbox
          key={key}
          checked={options[key]}
          onChange={(checked) => onChange({ ...options, [key]: checked })}
        >
          {LABELS[key]}
        </Checkbox>
      ))}
    </div>
  );
}

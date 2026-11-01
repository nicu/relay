import type { RuleOptions } from '../../shared/rules/model';
import { Checkbox } from '../primitives';
import styles from './RuleOptionsPresenter.module.css';

/** A change rule's options: Stop other rules on match. */
export function RuleOptionsPresenter({
  options,
  onChange,
}: {
  options: RuleOptions;
  onChange: (options: RuleOptions) => void;
}) {
  return (
    <div className={styles.checks}>
      <Checkbox
        testId="rule-options-stop-on-match"
        checked={options.stopOnMatch}
        onChange={(stopOnMatch) => onChange({ ...options, stopOnMatch })}
      >
        Stop other rules on match
      </Checkbox>
    </div>
  );
}

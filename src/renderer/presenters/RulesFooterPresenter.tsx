import { KeyStrip } from '../primitives';
import styles from './RulesFooterPresenter.module.css';

/** How rules combine. */
export function RulesFooterPresenter() {
  return (
    <KeyStrip>
      <span className={styles.text}>
        Every matching rule runs, top to bottom. Inbox wins over Hide.
      </span>
    </KeyStrip>
  );
}

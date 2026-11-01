import { Kbd, KeyStrip } from '../primitives';
import styles from './KeyHintsPresenter.module.css';

/** `J K Move  ↵ Open  …` under a list. */
export function KeyHintsPresenter({
  hints,
}: {
  hints: { keys: string[]; label: string }[];
}) {
  return (
    <KeyStrip testId="key-hints">
      {hints.map((hint) => (
        <span
          data-testid="key-hint"
          data-hint={hint.label}
          key={hint.label}
          className={styles.hint}
        >
          {hint.keys.map((key) => (
            <Kbd key={key}>{key}</Kbd>
          ))}
          {hint.label}
        </span>
      ))}
    </KeyStrip>
  );
}

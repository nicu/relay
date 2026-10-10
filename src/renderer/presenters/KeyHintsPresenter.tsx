import { Kbd, KeyStrip } from '../primitives';
import styles from './KeyHintsPresenter.module.css';

/** `J K Move  ↵ Open  …` under a list. */
export function KeyHintsPresenter({
  hints,
}: {
  hints: { keys: string[]; label: string }[];
}) {
  return (
    <KeyStrip>
      {hints.map((hint) => (
        <span key={hint.label} className={styles.hint}>
          {hint.keys.map((key) => (
            <Kbd key={key}>{key}</Kbd>
          ))}
          {hint.label}
        </span>
      ))}
    </KeyStrip>
  );
}

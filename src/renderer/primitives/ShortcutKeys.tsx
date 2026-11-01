import type { KeyboardEvent } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './ShortcutKeys.module.css';

interface ShortcutKeysProps {
  testId?: TestId;
  /** One string per key cap (`['⌘', 'K']`); empty shows `placeholder`. */
  keys: string[];
  /**
   * `recording`: waiting for keys (accent ring). `invalid`: the keys shown
   * can't be saved as they are (a clash, or a rule they break).
   */
  state?: 'idle' | 'recording' | 'invalid';
  /**
   * Keys pressed are being recorded: marked `data-recording` so key
   * handlers around it (the Settings modal) leave every key alone.
   */
  recording?: boolean;
  /** Shown instead of caps when there are no keys. */
  placeholder: string;
  /** Accessible name: what the shortcut is for. */
  label: string;
  onClick: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onBlur: () => void;
}

/** A shortcut drawn as small key caps; click it to record a new one. */
export function ShortcutKeys({
  testId,
  keys,
  state = 'idle',
  recording = false,
  placeholder,
  label,
  onClick,
  onKeyDown,
  onBlur,
}: ShortcutKeysProps) {
  return (
    <button
      {...testAttrs(testId, 'shortcut-keys', label)}
      type="button"
      className={[styles.keys, state !== 'idle' && styles[state]]
        .filter(Boolean)
        .join(' ')}
      aria-label={label}
      aria-pressed={state === 'recording'}
      data-recording={recording || undefined}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      {keys.length ? (
        keys.map((key, index) => (
          <kbd key={index} className={styles.cap}>
            {key}
          </kbd>
        ))
      ) : (
        <span className={styles.placeholder}>{placeholder}</span>
      )}
    </button>
  );
}

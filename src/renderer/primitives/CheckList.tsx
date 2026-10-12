import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './CheckList.module.css';

/**
 * `safe`: ticking only removes a copy (accent). `danger`: ticking removes
 * something for good (red ticks, red tag).
 */
type CheckTone = 'safe' | 'danger';

function Box({
  state,
  tone,
}: {
  state: 'on' | 'some' | 'off';
  tone: CheckTone;
}) {
  return (
    <span
      className={[
        styles.box,
        state !== 'off' && styles.boxOn,
        state !== 'off' && tone === 'danger' && styles.boxDanger,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {state === 'on' && <Icon name="check" size="xs" />}
      {state === 'some' && <Icon name="minus" size="xs" />}
    </span>
  );
}

/**
 * A card of choices under a header that ticks them all: the header's box
 * shows all, some (a dash) or none; a tag says what ticking means; sizes
 * sit on the right.
 */
export function CheckGroup({
  title,
  tag,
  tone,
  state,
  size,
  onToggle,
  children,
}: {
  title: string;
  /** "Downloads again", "Gone once cleared". */
  tag: string;
  tone: CheckTone;
  state: 'on' | 'some' | 'off';
  /** "492 MB". */
  size: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className={styles.group}>
      <button
        type="button"
        role="checkbox"
        aria-checked={state === 'some' ? 'mixed' : state === 'on'}
        className={styles.head}
        onClick={onToggle}
      >
        <Box state={state} tone={tone} />
        <span className={styles.title}>{title}</span>
        <span
          className={
            tone === 'danger' ? `${styles.tag} ${styles.tagDanger}` : styles.tag
          }
        >
          {tag}
        </span>
        <span className={styles.size}>{size}</span>
      </button>
      {children}
    </section>
  );
}

/** One choice: a box, what it is and a line about it, and its size. */
export function CheckRow({
  label,
  description,
  size,
  tone,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  size: string;
  tone: CheckTone;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      className={checked ? styles.row : `${styles.row} ${styles.off}`}
      onClick={() => onChange(!checked)}
    >
      <Box state={checked ? 'on' : 'off'} tone={tone} />
      <span className={styles.text}>
        <span className={styles.label}>{label}</span>
        <span className={styles.description}>{description}</span>
      </span>
      <span className={styles.size}>{size}</span>
    </button>
  );
}

/** "Select All · Jira data · None": quiet presets, the one in effect shown on. */
export function CheckPresets({
  label,
  options,
}: {
  label: string;
  options: { label: string; on: boolean; onPick: () => void }[];
}) {
  return (
    <span className={styles.presets}>
      <span className={styles.presetsLabel}>{label}</span>
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-pressed={option.on}
          className={
            option.on ? `${styles.preset} ${styles.presetOn}` : styles.preset
          }
          onClick={option.onPick}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

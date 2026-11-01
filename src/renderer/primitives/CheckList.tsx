import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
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
  testId,
  title,
  tag,
  tone,
  state,
  size,
  onToggle,
  children,
}: {
  testId?: TestId;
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
  const target = testId ?? deriveTestId('checkbox', title);
  return (
    <section className={styles.group}>
      <button
        {...testAttrs(target)}
        type="button"
        role="checkbox"
        aria-checked={state === 'some' ? 'mixed' : state === 'on'}
        className={styles.head}
        onClick={onToggle}
      >
        <Box state={state} tone={tone} />
        <span
          {...testAttrs(testPart(target, 'title'))}
          className={styles.title}
        >
          {title}
        </span>
        <span
          {...testAttrs(testPart(target, 'tag'))}
          className={
            tone === 'danger' ? `${styles.tag} ${styles.tagDanger}` : styles.tag
          }
        >
          {tag}
        </span>
        <span {...testAttrs(testPart(target, 'size'))} className={styles.size}>
          {size}
        </span>
      </button>
      {children}
    </section>
  );
}

/** One choice: a box, what it is and a line about it, and its size. */
export function CheckRow({
  testId,
  label,
  description,
  size,
  tone,
  checked,
  onChange,
}: {
  testId?: TestId;
  label: string;
  description: string;
  size: string;
  tone: CheckTone;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const target = testId ?? deriveTestId('checkbox', label);
  return (
    <button
      {...testAttrs(target)}
      type="button"
      role="checkbox"
      aria-checked={checked}
      className={checked ? styles.row : `${styles.row} ${styles.off}`}
      onClick={() => onChange(!checked)}
    >
      <Box state={checked ? 'on' : 'off'} tone={tone} />
      <span className={styles.text}>
        <span
          {...testAttrs(testPart(target, 'label'))}
          className={styles.label}
        >
          {label}
        </span>
        <span
          {...testAttrs(testPart(target, 'description'))}
          className={styles.description}
        >
          {description}
        </span>
      </span>
      <span {...testAttrs(testPart(target, 'size'))} className={styles.size}>
        {size}
      </span>
    </button>
  );
}

/** "Select All · Jira data · None": quiet presets, the one in effect shown on. */
export function CheckPresets({
  testId,
  label,
  options,
}: {
  testId?: TestId;
  label: string;
  options: { label: string; on: boolean; onPick: () => void }[];
}) {
  const target = testId ?? deriveTestId('check-presets', label);
  return (
    <span {...testAttrs(target)} className={styles.presets}>
      <span
        {...testAttrs(testPart(target, 'label'))}
        className={styles.presetsLabel}
      >
        {label}
      </span>
      {options.map((option) => (
        <button
          {...testAttrs(testPart(target, option.label))}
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

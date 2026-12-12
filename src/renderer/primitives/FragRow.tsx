import type { MouseEvent, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './FragRow.module.css';

/**
 * A segmented editor row (30px): `Field ⌄ | operator ⌄ | value`, parts split
 * by hairlines, an × on hover at the end.
 */
export function FragRow({
  testId,
  label,
  dropBefore,
  children,
}: {
  testId?: TestId;
  label: string;
  /** A drag would drop a row above this one: an accent line. */
  dropBefore?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      {...testAttrs(testId, 'frag-row', label)}
      className={dropBefore ? `${styles.frag} ${styles.drop}` : styles.frag}
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  );
}

interface FragPartProps {
  testId?: TestId;
  /** `grow` fills the rest; `muted` an operator; `placeholder` an unset value. */
  variant?: 'plain' | 'muted' | 'grow' | 'placeholder';
  /** Shows a ⌄ after the text: the part opens a picker. */
  chevron?: boolean;
  /** Accessible name when the text alone is unclear. */
  label?: string;
  expanded?: boolean;
  /** Before its words: the value's marks (a status's icon, a face). */
  lead?: ReactNode;
  /** Takes focus when its dialog opens (a value left to pick). */
  autoFocus?: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}

/** One part of a `FragRow`; each opens its own picker. */
export function FragPart({
  testId,
  variant = 'plain',
  chevron,
  label,
  expanded,
  lead,
  autoFocus,
  onClick,
  children,
}: FragPartProps) {
  return (
    <button
      type="button"
      {...testAttrs(testId, 'button', label ?? children)}
      className={`${styles.part} ${styles[variant]}`}
      data-autofocus={autoFocus || undefined}
      aria-label={label}
      aria-haspopup="true"
      aria-expanded={expanded}
      onClick={onClick}
    >
      {lead && <span className={styles.lead}>{lead}</span>}
      <span className={styles.text}>{children}</span>
      {chevron && (
        <span className={styles.chevron}>
          <Icon name="chevron-down" size="xs" />
        </span>
      )}
    </button>
  );
}

/** A number (durations, counts) or a date typed straight into the row. */
export function FragInput({
  testId,
  label,
  value,
  suffix,
  type = 'number',
  onChange,
}: {
  testId?: TestId;
  label: string;
  value: string;
  suffix?: string;
  /** `date`: an ISO day (YYYY-MM-DD). */
  type?: 'number' | 'date';
  onChange: (value: string) => void;
}) {
  return (
    <label className={`${styles.part} ${styles.grow} ${styles.inputPart}`}>
      <input
        {...testAttrs(testId, 'input', label)}
        className={styles.input}
        aria-label={label}
        {...(type === 'date'
          ? { type: 'date' }
          : { inputMode: 'decimal' as const, placeholder: '0' })}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {suffix && (
        <span
          {...testAttrs(
            testPart(testId ?? deriveTestId('input', label), 'suffix'),
          )}
          className={styles.suffix}
        >
          {suffix}
        </span>
      )}
    </label>
  );
}

/** The × that removes the row; shows on hover. */
export function FragRemove({
  testId,
  label,
  onClick,
}: {
  testId?: TestId;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      {...testAttrs(testId, 'button', label)}
      className={styles.remove}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon name="close" size="xs" />
    </button>
  );
}

export type RuleActionTone =
  | 'needs'
  | 'hide'
  | 'notify'
  | 'agent'
  | 'jira'
  | 'flow';

/** An action's 18px coloured square with its glyph. */
export function RuleActionIcon({
  tone,
  icon,
}: {
  tone: RuleActionTone;
  icon: IconName;
}) {
  return (
    <span className={`${styles.actionIcon} ${styles[`tone_${tone}`]}`}>
      <Icon name={icon} size="xs" />
    </span>
  );
}

import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './Chip.module.css';

interface ChipProps {
  testId?: TestId;
  /**
   * `filled`: on the inset, quiet (a toggle in a set, a chat's scope).
   * `outlined`: a hairline edge (an issue's property, a filter, an epic).
   */
  variant?: 'filled' | 'outlined';
  /** `rounded` corners, or a `pill`'s round ends (an epic, points). */
  shape?: 'rounded' | 'pill';
  /**
   * `sm`: 20px, the smallest text (an epic on a row). `md`: 20px. `lg`:
   * 24px, the smallest pointer target (a chip that's a button on its own).
   */
  size?: 'sm' | 'md' | 'lg';
  /** Before the text: an icon, a status, a dot, a face or faces. */
  lead?: ReactNode;
  /** After the text: a mark (a change not in Jira yet: `SyncMark`), a ×. */
  mark?: ReactNode;
  /** In the accent: chosen (a filter that's on, Code on). */
  on?: boolean;
  /** Its text in the monospaced face (a `/`, a key). */
  mono?: boolean;
  /** The keyboard is on it while focus stays elsewhere (⌘P's Tab). */
  active?: boolean;
  /** Tooltip ("Assignee", "Priority"); none when it previews. */
  title?: string;
  /**
   * The pointer resting on it (`element`) or leaving it (null): a hover
   * card of what it names (an epic's preview) shows instead of a tooltip.
   */
  onPreview?: (element: Element | null) => void;
  /** Its element's id (a menu dropping from it). */
  id?: string;
  /** Set when it does something: a button with a hover. */
  onClick?: () => void;
  /** A toggle's state (`aria-pressed`), or with `popup` its popup open. */
  pressed?: boolean;
  popup?: 'dialog' | 'menu';
  buttonRef?: Ref<HTMLButtonElement>;
  /** Set when it can be taken away: a × at its end (a filter in place). */
  onRemove?: () => void;
  /** The ×'s name and tooltip ("Remove the status filter"). */
  removeLabel?: string;
  children: ReactNode;
}

/**
 * A chip: a short value in a box (an issue's status, a filter, an epic, a
 * toggle in a set of options, what a chat is about). One treatment in a
 * few sizes, filled or outlined, rounded or a pill; a button when it does
 * something, with a × when it can be taken away.
 */
export function Chip({
  testId,
  variant = 'filled',
  shape = 'rounded',
  size = 'md',
  lead,
  mark,
  on = false,
  mono = false,
  active = false,
  title,
  onPreview,
  id,
  onClick,
  pressed,
  popup,
  buttonRef,
  onRemove,
  removeLabel = 'Remove',
  children,
}: ChipProps) {
  const target = testId ?? deriveTestId('chip', children);
  const className = [
    styles.chip,
    styles[variant],
    styles[size],
    shape === 'pill' && styles.pill,
    on && styles.on,
    mono && styles.mono,
    active && styles.active,
  ]
    .filter(Boolean)
    .join(' ');
  const tooltip = onPreview ? undefined : title;
  const hover = onPreview && {
    onMouseEnter: (event: { currentTarget: Element }) =>
      onPreview(event.currentTarget),
    onMouseLeave: () => onPreview(null),
    onMouseDown: () => onPreview(null),
  };
  const content = (
    <>
      {lead}
      <span {...testAttrs(testPart(target, 'text'))} className={styles.text}>
        {children}
      </span>
      {mark}
    </>
  );
  const button = (part: string, ownId?: string) =>
    onClick && (
      <button
        {...testAttrs(target)}
        ref={buttonRef}
        type="button"
        id={ownId}
        className={part}
        data-tooltip={tooltip}
        {...hover}
        aria-pressed={popup ? undefined : pressed}
        aria-haspopup={popup}
        aria-expanded={popup ? !!pressed : undefined}
        onClick={onClick}
      >
        {content}
      </button>
    );
  if (onRemove) {
    return (
      <span id={id} className={`${className} ${styles.removable}`}>
        {button(`${styles.part} ${styles.pressable}`) ?? (
          <span
            {...testAttrs(target)}
            className={styles.part}
            data-tooltip={tooltip}
            {...hover}
          >
            {content}
          </span>
        )}
        <button
          {...testAttrs(testPart(target, 'remove'))}
          type="button"
          className={styles.remove}
          aria-label={removeLabel}
          data-tooltip={removeLabel}
          onClick={onRemove}
        >
          <Icon name="close" size="xs" />
        </button>
      </span>
    );
  }
  return (
    button(`${className} ${styles.pressable}`, id) ?? (
      <span
        {...testAttrs(target)}
        id={id}
        className={className}
        data-tooltip={tooltip}
        {...hover}
      >
        {content}
      </span>
    )
  );
}

/** Small overlapping faces as a chip's lead (a filter's people). */
export function ChipFaces({ children }: { children: ReactNode }) {
  return <span className={styles.faces}>{children}</span>;
}

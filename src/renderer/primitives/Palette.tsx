import type {
  KeyboardEventHandler,
  MouseEventHandler,
  ReactNode,
  Ref,
} from 'react';
import { Kbd } from './Kbd';
import styles from './Palette.module.css';

/**
 * The command palette's sheet: a translucent, blurred panel near the top of
 * the window over a scrim. A press on the scrim dismisses it.
 */
export function PaletteDialog({
  label,
  onDismiss,
  children,
}: {
  label: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <div className={styles.scrim} onMouseDown={onDismiss} />
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {children}
      </div>
    </>
  );
}

/** What the palette acts on: a key and a title, or a count. */
export function PaletteChip({
  issueKey,
  children,
}: {
  issueKey?: string;
  children: ReactNode;
}) {
  return (
    <span className={styles.chip}>
      {issueKey && <span className={styles.chipKey}>{issueKey}</span>}
      <span className={styles.chipText}>{children}</span>
    </span>
  );
}

/** The palette's 16px query field, driving the list below it. */
export function PaletteInput({
  inputRef,
  label,
  placeholder,
  value,
  listId,
  activeId,
  onChange,
  onKeyDown,
}: {
  inputRef?: Ref<HTMLInputElement>;
  label: string;
  placeholder: string;
  value: string;
  /** The listbox it controls, and its active option. */
  listId: string;
  activeId?: string;
  onChange: (value: string) => void;
  onKeyDown: KeyboardEventHandler<HTMLInputElement>;
}) {
  return (
    <div className={styles.inputRow}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        aria-label={label}
        className={styles.input}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        spellCheck={false}
        autoFocus
      />
    </div>
  );
}

/** A section heading in the palette list. */
export function PaletteHeading({ children }: { children: ReactNode }) {
  return (
    <div className={styles.heading} role="presentation">
      {children}
    </div>
  );
}

/** One palette row: lead glyph, key, label (with the matched run), meta, keys. */
export function PaletteItem({
  id,
  lead,
  issueKey,
  label,
  match,
  meta,
  keys = [],
  active,
  onPointerMove,
  onSelect,
}: {
  id: string;
  lead?: ReactNode;
  issueKey?: string;
  label: string;
  /** The matched run of `label`, `[start, end)`, drawn in the accent. */
  match?: [number, number];
  meta?: string;
  /** Shortcut, one key cap each. */
  keys?: string[];
  active: boolean;
  onPointerMove: () => void;
  onSelect: () => void;
}) {
  const onMouseDown: MouseEventHandler = (event) => event.preventDefault();
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      className={active ? `${styles.item} ${styles.active}` : styles.item}
      onMouseMove={onPointerMove}
      // Keep focus in the input; the click runs the row.
      onMouseDown={onMouseDown}
      onClick={onSelect}
    >
      {lead && <span className={styles.lead}>{lead}</span>}
      {issueKey && <span className={styles.key}>{issueKey}</span>}
      <span className={styles.label}>
        {match ? (
          <>
            {label.slice(0, match[0])}
            <mark className={styles.mark}>
              {label.slice(match[0], match[1])}
            </mark>
            {label.slice(match[1])}
          </>
        ) : (
          label
        )}
      </span>
      {(meta || keys.length > 0) && (
        <span className={styles.trailing}>
          {meta && <span className={styles.meta}>{meta}</span>}
          {keys.map((key, index) => (
            <Kbd key={index} variant="cap">
              {key}
            </Kbd>
          ))}
        </span>
      )}
    </div>
  );
}

/** The palette's key legend: `↑ ↓ Navigate · ↵ Run · Esc Close`. */
export function PaletteFooter({
  hints,
}: {
  hints: { keys: string[]; label: string }[];
}) {
  return (
    <div className={styles.footer}>
      {hints.map((hint) => (
        <span key={hint.label} className={styles.hint}>
          {hint.keys.map((key) => (
            <Kbd key={key} variant="cap">
              {key}
            </Kbd>
          ))}
          {hint.label}
        </span>
      ))}
    </div>
  );
}

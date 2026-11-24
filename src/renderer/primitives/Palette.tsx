import type {
  KeyboardEventHandler,
  MouseEventHandler,
  ReactNode,
  Ref,
} from 'react';
import { Icon } from './Icon';
import { CheckboxBox } from './Checkbox';
import { Kbd } from './Kbd';
import { Floating } from './Floating';
import { KeyStrip } from './KeyStrip';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './Palette.module.css';

/**
 * The command palette's sheet: a translucent, blurred panel near the top of
 * the window over a scrim, in the window's top layer (`Floating`), so it's
 * over every dialog and sheet. A press on the scrim, or the window losing
 * focus, dismisses it.
 */
export function PaletteDialog({
  testId,
  label,
  inline,
  onDismiss,
  children,
}: {
  testId?: TestId;
  label: string;
  /**
   * The window's whole content instead (the spotlight), no scrim: `glass`
   * over the window's native frosted glass (a light tint, the window's own
   * corners and shadow), `solid` where there is none.
   */
  inline?: 'glass' | 'solid';
  onDismiss: () => void;
  children: ReactNode;
}) {
  const target = testId ?? deriveTestId('palette', label);
  if (inline) {
    return (
      <div
        {...testAttrs(target)}
        role="dialog"
        aria-label={label}
        className={`${styles.dialog} ${styles.inline} ${styles[inline]}`}
      >
        {children}
      </div>
    );
  }
  return (
    <Floating
      testId={target}
      anchor="sheet"
      label={label}
      className={styles.dialog}
      onDismiss={onDismiss}
    >
      {children}
    </Floating>
  );
}

/** What the palette acts on: a key and a title, or a count. */
export function PaletteChip({
  testId,
  lead,
  children,
}: {
  testId?: TestId;
  /** The issue it acts on, drawn as rows draw keys (`IssueKeyPresenter`). */
  lead?: ReactNode;
  children: ReactNode;
}) {
  const target = testId ?? 'palette-chip';
  return (
    <span {...testAttrs(target)} className={styles.chip}>
      {lead}
      <span
        {...testAttrs(testPart(target, 'text'))}
        className={styles.chipText}
      >
        {children}
      </span>
    </span>
  );
}

/** The palette's 16px query field, driving the list below it. */
export function PaletteInput({
  testId,
  inputRef,
  label,
  placeholder,
  value,
  listId,
  activeId,
  onChange,
  onKeyDown,
}: {
  testId?: TestId;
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
        {...testAttrs(testId, 'palette-input')}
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
        data-autofocus
      />
    </div>
  );
}

/** A section heading in the palette list (or a menu's, `menu`). */
export function PaletteHeading({
  testId,
  menu,
  children,
}: {
  testId?: TestId;
  menu?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      {...testAttrs(testId, menu ? 'menu-heading' : 'palette-heading')}
      className={
        menu ? `${styles.heading} ${styles.menuHeading}` : styles.heading
      }
      role="presentation"
      title={menu && typeof children === 'string' ? children : undefined}
    >
      {/* A menu's heading is one line: a long one ends in an ellipsis. */}
      {menu ? <span className={styles.headingText}>{children}</span> : children}
    </div>
  );
}

/** A hairline between a menu's groups. */
export function PaletteSeparator() {
  return <div className={styles.separator} role="separator" />;
}

/**
 * A label in runs: the path before its last `›` (`Settings ›`) dimmed, the
 * matched part in the accent.
 */
function labelRuns(label: string, match?: [number, number]) {
  const cut = label.lastIndexOf(' › ');
  const pathEnd = cut < 0 ? 0 : cut + 3;
  const edges = [...new Set([0, pathEnd, ...(match ?? []), label.length])].sort(
    (a, b) => a - b,
  );
  return edges.slice(0, -1).map((start, index) => {
    const end = edges[index + 1];
    if (start === end) return null;
    const text = label.slice(start, end);
    const hit = !!match && start >= match[0] && end <= match[1];
    const path = end <= pathEnd;
    return hit ? (
      <mark
        key={start}
        className={path ? `${styles.mark} ${styles.path}` : styles.mark}
      >
        {text}
      </mark>
    ) : path ? (
      <span key={start} className={styles.path}>
        {text}
      </span>
    ) : (
      text
    );
  });
}

/**
 * One palette row: lead glyph, key, label (with the matched run), meta, keys;
 * with an excerpt, a second line of where else it matched. The key is the
 * app's key (`IssueKeyPresenter`, `keyMark`), as in every row. `menu`: a menu's row,
 * its lead in one fixed slot (`--menu-lead-w`) so every menu's labels line
 * up, whatever leads them (a face, a type icon, a status, a dot); `checked`:
 * a chosen one, tinted, its check mark at the end (a picker's rows,
 * `PickerListContainer`, are these too); with `onToggle`, a checkbox in front instead, which
 * toggles on its own (the menu stays open) while the row runs and closes;
 * `disabled` rows are dimmed and can't run.
 */
export function PaletteItem({
  testId,
  id,
  menu,
  submenu,
  checked,
  disabled,
  lead,
  issueKey,
  keyMark,
  label,
  match,
  path,
  excerpt,
  meta,
  metaMono,
  aside,
  mark,
  status,
  keys = [],
  active,
  onPointerMove,
  onSelect,
  onToggle,
}: {
  testId?: TestId;
  id: string;
  menu?: boolean;
  /** Opens a submenu: a chevron at the end. */
  submenu?: boolean;
  checked?: boolean;
  disabled?: boolean;
  lead?: ReactNode;
  /** The issue it is, for its test id and `data-issue-key`. */
  issueKey?: string;
  /** Its issue's key, before the label (`IssueKeyPresenter`). */
  keyMark?: ReactNode;
  label: string;
  /** The matched run of `label`, `[start, end)`, drawn in the accent. */
  match?: [number, number];
  /**
   * Where a found row lives (a searched menu's submenus: `Status`,
   * `Ask the Assistant`), before the label and quieter; only it shortens,
   * so the label stays whole.
   */
  path?: string;
  /** "Description", and its words around the match (`hit` drawn in the accent). */
  excerpt?: { label: string; runs: { text: string; hit?: boolean }[] };
  meta?: string;
  /** `meta` in mono, so rows of the same shape line up (`15:02 · a93dcf8`). */
  metaMono?: boolean;
  /** Drawn before `meta` (an epic's `Label`). */
  aside?: ReactNode;
  /** Before `meta`: the issue has a tab (a dot) or is pinned (a star). */
  mark?: 'open' | 'pinned';
  /** First after the label, before the check (a chat's state). */
  status?: ReactNode;
  /** Shortcut, one key cap each. */
  keys?: string[];
  active: boolean;
  /** The pointer over it; unset where its list moves the cursor (a picker). */
  onPointerMove?: () => void;
  /** A click runs it; unset where its list handles the click (a picker). */
  onSelect?: () => void;
  /** Its checkbox, in front: toggles alone, without running the row. */
  onToggle?: () => void;
}) {
  const onMouseDown: MouseEventHandler = (event) => event.preventDefault();
  const box = onToggle && checked !== undefined;
  // An issue's words are its data: its key says which it is.
  const target =
    testId ??
    deriveTestId(
      menu ? 'menu-item' : 'palette-item',
      issueKey ? 'issue' : label,
    );
  const title = (
    <>
      {keyMark && <span className={styles.keyGroup}>{keyMark}</span>}
      {path && (
        <span
          {...testAttrs(testPart(target, 'path'))}
          className={styles.where}
        >{`${path} ›`}</span>
      )}
      <span
        {...testAttrs(testPart(target, 'label'))}
        className={path ? `${styles.label} ${styles.found}` : styles.label}
      >
        {labelRuns(label, match)}
      </span>
    </>
  );
  const classes = [
    styles.item,
    menu && styles.menuItem,
    checked && styles.chosen,
    excerpt && styles.tall,
    active && styles.active,
    disabled && styles.disabled,
  ].filter(Boolean);
  return (
    <div
      {...testAttrs(target)}
      data-issue-key={issueKey}
      id={id}
      role={checked === undefined ? 'option' : 'menuitemcheckbox'}
      aria-selected={active}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      className={classes.join(' ')}
      onMouseMove={onPointerMove}
      // Keep focus in the input; the click runs the row.
      onMouseDown={onMouseDown}
      onClick={disabled ? undefined : onSelect}
    >
      {box && (
        <span
          {...testAttrs(testPart(target, 'toggle'))}
          className={styles.toggle}
          onMouseDown={onMouseDown}
          onClick={(event) => {
            // The box alone: the row doesn't run, the menu stays.
            event.stopPropagation();
            if (!disabled) onToggle();
          }}
        >
          <CheckboxBox checked={checked} />
        </span>
      )}
      {lead && <span className={styles.lead}>{lead}</span>}
      {excerpt ? (
        <span className={styles.body}>
          <span className={styles.line}>{title}</span>
          <span
            {...testAttrs(testPart(target, 'excerpt'))}
            className={styles.excerpt}
          >
            <span className={styles.excerptLabel}>{excerpt.label} · </span>
            {excerpt.runs.map((run, index) =>
              run.hit ? (
                <mark key={index} className={styles.mark}>
                  {run.text}
                </mark>
              ) : (
                run.text
              ),
            )}
          </span>
        </span>
      ) : (
        title
      )}
      {(meta ||
        aside ||
        mark ||
        status ||
        keys.length > 0 ||
        submenu ||
        (checked !== undefined && !box)) && (
        <span className={styles.trailing}>
          {status}
          {/* In a menu that checks, every row keeps the check's place before
              its meta, so the checks line up. */}
          {checked !== undefined && !box && (
            <span
              className={
                checked ? styles.check : `${styles.check} ${styles.unchecked}`
              }
            >
              <Icon name="check" size="sm" />
            </span>
          )}
          {aside && <span className={styles.aside}>{aside}</span>}
          {mark === 'open' && (
            <span className={styles.openMark} aria-label="Open" />
          )}
          {mark === 'pinned' && (
            <span className={styles.pinMark} aria-label="Pinned">
              <Icon name="star-filled" size="xs" />
            </span>
          )}
          {meta && (
            <span
              {...testAttrs(testPart(target, 'meta'))}
              className={
                metaMono ? `${styles.meta} ${styles.mono}` : styles.meta
              }
            >
              {meta}
            </span>
          )}
          {menu
            ? // A menu's shortcut reads as text, as a native menu's does:
              // `⇧⌘C`, or `Ctrl+Shift+C` where keys are words.
              keys.length > 0 && (
                <span className={styles.shortcut}>
                  {keys.join(keys.some((key) => key.length > 1) ? '+' : '')}
                </span>
              )
            : keys.map((key, index) => (
                <Kbd key={index} variant="cap">
                  {key}
                </Kbd>
              ))}
          {submenu && (
            <span className={styles.submenu}>
              <Icon name="chevron" size="xs" />
            </span>
          )}
        </span>
      )}
    </div>
  );
}

/** The palette's tip ("Type 2318 to jump to ONE-2318"), under its rows. */
export function PaletteFooter({
  testId,
  note,
}: {
  testId?: TestId;
  note: string;
}) {
  const target = testId ?? 'palette-footer';
  return (
    <KeyStrip testId={target} variant="palette">
      <span {...testAttrs(testPart(target, 'note'))} className={styles.note}>
        {note}
      </span>
    </KeyStrip>
  );
}

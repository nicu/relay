import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Icon, type IconName } from './Icon';
import { ToolButton } from './ToolButton';
import styles from './Settings.module.css';

/**
 * The Settings sheet: a large rounded panel centred over the window, on a
 * scrim that dismisses it, with a × in its top-right corner.
 */
export function SettingsSheet({
  sheetRef,
  label,
  closeLabel,
  closeShortcut,
  onDismiss,
  children,
}: {
  sheetRef?: Ref<HTMLDivElement>;
  label: string;
  closeLabel: string;
  closeShortcut?: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <div className={styles.scrim} onMouseDown={onDismiss} />
      <div
        ref={sheetRef}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {children}
        <span className={styles.close}>
          <ToolButton
            icon="close"
            size="header"
            label={closeLabel}
            shortcut={closeShortcut}
            onClick={onDismiss}
          />
        </span>
      </div>
    </>
  );
}

/** A section in the sheet's column: icon, name, search hit count. */
export function SettingsNavItem({
  icon,
  label,
  hits,
  active,
  dimmed,
  onSelect,
}: {
  icon: IconName;
  label: string;
  hits?: number;
  active: boolean;
  /** Searching and this section has no hits. */
  dimmed?: boolean;
  onSelect: () => void;
}) {
  const className = [
    styles.nav,
    active && styles.navOn,
    dimmed && styles.navDim,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      className={className}
      aria-current={active ? 'page' : undefined}
      onClick={onSelect}
    >
      <span className={styles.navIcon}>
        <Icon name={icon} size="md" />
      </span>
      <span className={styles.navLabel}>{label}</span>
      {hits !== undefined && hits > 0 && (
        <span className={styles.navHits}>{hits}</span>
      )}
    </button>
  );
}

/** The page's 20px title and its one-line description. */
export function SettingsPageTitle({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className={styles.pageTitle}>
      <h1 className={styles.h1}>{title}</h1>
      {description && <p className={styles.lede}>{description}</p>}
    </div>
  );
}

/** A group's title, with a quiet "› group" breadcrumb in search results. */
export function SettingsGroupTitle({
  title,
  crumb,
}: {
  title: string;
  crumb?: string;
}) {
  return (
    <div className={styles.groupTitle}>
      {title}
      {crumb && <span className={styles.crumb}>{crumb}</span>}
    </div>
  );
}

/** The rounded card holding a group's rows, hairlines between them. */
export function SettingsCard({ children }: { children: ReactNode }) {
  return <div className={styles.card}>{children}</div>;
}

function Highlight({
  text,
  match,
}: {
  text: string;
  match?: [number, number];
}) {
  if (!match) return <>{text}</>;
  return (
    <>
      {text.slice(0, match[0])}
      <mark className={styles.mark}>{text.slice(match[0], match[1])}</mark>
      {text.slice(match[1])}
    </>
  );
}

/**
 * One setting: label and description on the left, its control on the right.
 * Unavailable rows are dimmed, inert and say "Coming soon"; `flash` pulses the
 * row once (opened from ⌘K or a link).
 */
export function SettingsRow({
  rowId,
  label,
  match,
  description,
  soon,
  flash,
  children,
}: {
  rowId: string;
  label?: string;
  /** The searched run of `label`, `[start, end)`. */
  match?: [number, number];
  description?: string;
  soon?: string;
  flash?: boolean;
  children?: ReactNode;
}) {
  const className = [styles.row, soon && styles.off, flash && styles.flash]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={className} data-setting-row={rowId}>
      {(label || description) && (
        <div className={styles.labels}>
          {label && (
            <span className={styles.label}>
              <Highlight text={label} match={match} />
              {soon && <span className={styles.soon}>{soon}</span>}
            </span>
          )}
          {description && (
            <span className={styles.description}>{description}</span>
          )}
        </div>
      )}
      {children && (
        <div className={styles.control} inert={!!soon}>
          {children}
        </div>
      )}
    </div>
  );
}

/** A card section with its own padding (theme cards, the account). */
export function SettingsBlock({
  rowId,
  flash,
  children,
}: {
  rowId: string;
  flash?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={flash ? `${styles.block} ${styles.flash}` : styles.block}
      data-setting-row={rowId}
    >
      {children}
    </div>
  );
}

/**
 * A 28px settings control button. `pick` drops a menu (chevron), `danger`
 * is red text for destructive actions.
 */
export function SettingsButton({
  variant = 'default',
  icon,
  label,
  buttonRef,
  expanded,
  disabled,
  onClick,
  children,
}: {
  variant?: 'default' | 'pick' | 'danger';
  /** Trailing glyph (an outgoing link's arrow). */
  icon?: IconName;
  /** Accessible name when the text alone is unclear. */
  label?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  expanded?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`${styles.button} ${styles[variant]}`}
      aria-label={label}
      aria-haspopup={variant === 'pick' ? 'menu' : undefined}
      aria-expanded={variant === 'pick' ? !!expanded : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
      {variant === 'pick' && (
        <span className={styles.buttonIcon}>
          <Icon name="chevron-down" size="xs" />
        </span>
      )}
      {icon && (
        <span className={styles.buttonIcon}>
          <Icon name={icon} size="xs" />
        </span>
      )}
    </button>
  );
}

/** A native time field (`HH:MM`) drawn like a settings control. */
export function SettingsTimeInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      type="time"
      className={styles.time}
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** A 240px monospace text field. */
export function SettingsInput({
  label,
  value,
  placeholder,
  onChange,
  onBlur,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  return (
    <input
      type="text"
      className={styles.input}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onBlur}
    />
  );
}

/** A narrow numeric field (a port); the caller parses and clamps. */
export function SettingsNumberInput({
  label,
  value,
  min,
  max,
  onChange,
  onBlur,
  onKeyDown,
}: {
  label: string;
  value: string;
  min: number;
  max: number;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      className={`${styles.input} ${styles.number}`}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      value={value}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    />
  );
}

/** A name edited in place, drawn like the account's name until focused. */
export function SettingsNameInput({
  label,
  value,
  onChange,
  onBlur,
  onKeyDown,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <input
      type="text"
      className={styles.nameInput}
      aria-label={label}
      value={value}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    />
  );
}

/** A quiet line under a name ("Claude Code 1.0.4 · last used 2 minutes ago"). */
export function SettingsMeta({ children }: { children: ReactNode }) {
  return <span className={styles.meta}>{children}</span>;
}

/** Quiet read-only value on a row's right. */
export function SettingsValue({ children }: { children: ReactNode }) {
  return <span className={styles.value}>{children}</span>;
}

/** Small separator text between two controls ("–", "at"). */
export function SettingsJoiner({ children }: { children: ReactNode }) {
  return <span className={styles.joiner}>{children}</span>;
}

export type ThemePreview = 'system' | 'graphite' | 'paper';

/** A theme to pick: a miniature window in its colours, then a radio and name. */
export function SettingsThemeCard({
  preview,
  name,
  selected,
  onSelect,
}: {
  preview: ThemePreview;
  name: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={selected ? `${styles.theme} ${styles.themeOn}` : styles.theme}
      onClick={onSelect}
    >
      <span className={`${styles.preview} ${styles[preview]}`}>
        <span className={styles.previewSide} />
        <span className={styles.previewMain}>
          <i className={styles.previewBar} />
          <i className={styles.previewLine} />
          <i className={styles.previewLine} />
          <i className={styles.previewAccent} />
        </span>
      </span>
      <span className={styles.themeName}>
        <span className={styles.radio} />
        {name}
      </span>
    </button>
  );
}

/** The account's name (13.5px) above its site line. */
export function SettingsIdentity({
  name,
  detail,
}: {
  name: string;
  detail?: string;
}) {
  return (
    <span className={styles.identity}>
      <span className={styles.identityName}>{name}</span>
      {detail && <span className={styles.identityDetail}>{detail}</span>}
    </span>
  );
}

/** Green "✓ Connected". */
export function SettingsConnected({ children }: { children: ReactNode }) {
  return (
    <span className={styles.connected}>
      <Icon name="check" size="sm" />
      {children}
    </span>
  );
}

/** Nothing matched the search. */
export function SettingsEmpty({
  title,
  note,
}: {
  title: string;
  note: string;
}) {
  return (
    <div className={styles.empty}>
      <span>{title}</span>
      <span className={styles.note}>{note}</span>
    </div>
  );
}

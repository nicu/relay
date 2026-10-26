import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import { ModalSheet } from './Sheet';
import { ToolButton } from './ToolButton';
import styles from './Settings.module.css';

/**
 * The Settings sheet: a `ModalSheet` sized for Settings, with a × in its
 * top-right corner.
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
    <ModalSheet
      sheetRef={sheetRef}
      label={label}
      size="settings"
      onDismiss={onDismiss}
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
    </ModalSheet>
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

function Highlight({
  text,
  match,
}: {
  text: string;
  match?: [number, number];
}) {
  if (!match) return <>{text}</>;
  // One span: the label is a flex row, whose gap would split loose text nodes.
  return (
    <span>
      {text.slice(0, match[0])}
      <mark className={styles.mark}>{text.slice(match[0], match[1])}</mark>
      {text.slice(match[1])}
    </span>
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

export type ThemePreview = 'system' | 'light' | 'dark';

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

/** A license's full text under its package's row, as the package wrote it. */
export function SettingsLicenseText({ children }: { children: string }) {
  return (
    <pre className={`${styles.block} ${styles.licenseText}`}>{children}</pre>
  );
}

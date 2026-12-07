import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import { ModalSheet } from './Sheet';
import { ToolButton } from './ToolButton';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './Settings.module.css';

/**
 * The Settings sheet: a `ModalSheet` sized for Settings, with a × in its
 * top-right corner.
 */
export function SettingsSheet({
  testId,
  sheetRef,
  label,
  closeLabel,
  closeShortcut,
  onDismiss,
  children,
}: {
  testId?: TestId;
  sheetRef?: Ref<HTMLDivElement>;
  label: string;
  closeLabel: string;
  closeShortcut?: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const target = testId ?? 'settings-sheet';
  return (
    <ModalSheet
      testId={target}
      sheetRef={sheetRef}
      label={label}
      size="settings"
      onDismiss={onDismiss}
    >
      {children}
      <span className={styles.close}>
        <ToolButton
          testId={testPart(target, 'close')}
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
  testId,
  title,
  description,
}: {
  testId?: TestId;
  title: string;
  description?: string;
}) {
  const target = testId ?? 'settings-page';
  return (
    <div {...testAttrs(target)} className={styles.pageTitle}>
      <h1 {...testAttrs(testPart(target, 'title'))} className={styles.h1}>
        {title}
      </h1>
      {description && (
        <p
          {...testAttrs(testPart(target, 'description'))}
          className={styles.lede}
        >
          {description}
        </p>
      )}
    </div>
  );
}

/** A group's title, with a quiet "› group" breadcrumb in search results. */
export function SettingsGroupTitle({
  testId,
  title,
  crumb,
}: {
  testId?: TestId;
  title: string;
  crumb?: string;
}) {
  const target = testId ?? 'settings-group-title';
  return (
    <div {...testAttrs(target)} className={styles.groupTitle}>
      {title}
      {crumb && (
        <span
          {...testAttrs(testPart(target, 'crumb'))}
          className={styles.crumb}
        >
          {crumb}
        </span>
      )}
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
  testId,
  rowId,
  label,
  match,
  description,
  soon,
  flash,
  children,
}: {
  testId?: TestId;
  rowId: string;
  label?: string;
  /** The searched run of `label`, `[start, end)`. */
  match?: [number, number];
  description?: string;
  soon?: string;
  flash?: boolean;
  children?: ReactNode;
}) {
  const target = testId ?? deriveTestId('settings-row', rowId);
  const className = [styles.row, soon && styles.off, flash && styles.flash]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(target)} className={className} data-setting-row={rowId}>
      {(label || description) && (
        <div className={styles.labels}>
          {label && (
            <span
              {...testAttrs(testPart(target, 'label'))}
              className={styles.label}
            >
              <Highlight text={label} match={match} />
              {soon && (
                <span
                  {...testAttrs(testPart(target, 'soon'))}
                  className={styles.soon}
                >
                  {soon}
                </span>
              )}
            </span>
          )}
          {description && (
            <span
              {...testAttrs(testPart(target, 'description'))}
              className={styles.description}
            >
              {description}
            </span>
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
  testId,
  rowId,
  flash,
  children,
}: {
  testId?: TestId;
  rowId: string;
  flash?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      {...testAttrs(testId, 'settings-block', rowId)}
      className={flash ? `${styles.block} ${styles.flash}` : styles.block}
      data-setting-row={rowId}
    >
      {children}
    </div>
  );
}

export type ThemePreview = 'system' | 'light' | 'dark' | 'custom';

/** A theme to pick: a miniature window in its colours, then a radio and name. */
export function SettingsThemeCard({
  testId,
  preview,
  name,
  selected,
  onSelect,
}: {
  testId?: TestId;
  preview: ThemePreview;
  name: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      {...testAttrs(testId, 'theme-card', name)}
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
  testId,
  name,
  detail,
}: {
  testId?: TestId;
  name: string;
  detail?: string;
}) {
  const target = testId ?? 'settings-identity';
  return (
    <span {...testAttrs(target)} className={styles.identity}>
      <span
        {...testAttrs(testPart(target, 'name'))}
        className={styles.identityName}
      >
        {name}
      </span>
      {detail && (
        <span
          {...testAttrs(testPart(target, 'detail'))}
          className={styles.identityDetail}
        >
          {detail}
        </span>
      )}
    </span>
  );
}

/** Green "✓ Connected". */
export function SettingsConnected({
  testId,
  children,
}: {
  testId?: TestId;
  children: ReactNode;
}) {
  return (
    <span
      {...testAttrs(testId, 'settings-connected')}
      className={styles.connected}
    >
      <Icon name="check" size="sm" />
      {children}
    </span>
  );
}

/** Nothing matched the search. */
export function SettingsEmpty({
  testId,
  title,
  note,
}: {
  testId?: TestId;
  title: string;
  note: string;
}) {
  const target = testId ?? 'settings-empty';
  return (
    <div {...testAttrs(target)} className={styles.empty}>
      <span {...testAttrs(testPart(target, 'title'))}>{title}</span>
      <span {...testAttrs(testPart(target, 'note'))} className={styles.note}>
        {note}
      </span>
    </div>
  );
}

/** A license's full text under its package's row, as the package wrote it. */
export function SettingsLicenseText({
  testId,
  children,
}: {
  testId?: TestId;
  children: string;
}) {
  return (
    <pre
      {...testAttrs(testId, 'settings-license-text')}
      className={`${styles.block} ${styles.licenseText}`}
    >
      {children}
    </pre>
  );
}

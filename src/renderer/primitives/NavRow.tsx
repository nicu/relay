import type { ReactNode } from 'react';
import type { EpicTone } from '../../shared/workflow';
import { Icon, type IconName } from './Icon';
import { Badge } from './Badge';
import { Swatch } from './Swatch';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './NavRow.module.css';

interface NavRowProps {
  testId?: TestId;
  /** Leading glyph: an icon, or an epic's colour swatch. */
  icon?: IconName;
  swatch?: EpicTone;
  label: string;
  active?: boolean;
  /** Icon-only row for the collapsed rail; the label becomes a tooltip. */
  compact?: boolean;
  badge?: number;
  /** Quiet trailing value such as a count or total ("25h"). */
  trailing?: ReactNode;
  /** Keyboard hint after the label (Settings' `⌘,`), as text at the label's
      size, as a menu row's is. */
  shortcut?: string;
  /** Search hits in this row's section, shown when above zero. */
  hits?: number;
  /** Searching and this row has no hits: faded icon, muted label. */
  dimmed?: boolean;
  onSelect?: () => void;
}

export function NavRow({
  testId,
  icon,
  swatch,
  label,
  active,
  compact,
  badge,
  trailing,
  shortcut,
  hits,
  dimmed,
  onSelect,
}: NavRowProps) {
  const target = testId ?? deriveTestId('nav-row', label);
  const className = [
    styles.row,
    active && styles.active,
    compact && styles.compact,
    dimmed && styles.dimmed,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      {...testAttrs(target)}
      type="button"
      className={className}
      aria-current={active ? 'page' : undefined}
      aria-label={compact ? label : undefined}
      data-tooltip={compact ? label : undefined}
      onClick={onSelect}
    >
      <span
        className={swatch ? `${styles.icon} ${styles.swatch}` : styles.icon}
      >
        {swatch ? (
          <Swatch tone={swatch} />
        ) : (
          icon && <Icon name={icon} size="md" />
        )}
      </span>
      {!compact && (
        <span
          {...testAttrs(testPart(target, 'label'))}
          className={styles.label}
        >
          {label}
        </span>
      )}
      {badge !== undefined && badge > 0 && (
        <span className={styles.badge}>
          <Badge
            testId={testPart(target, 'badge')}
            count={badge}
            compact={compact}
          />
        </span>
      )}
      {!compact && trailing !== undefined && (
        <span
          {...testAttrs(testPart(target, 'trailing'))}
          className={styles.trailing}
        >
          {trailing}
        </span>
      )}
      {!compact && shortcut && (
        <kbd
          {...testAttrs(testPart(target, 'shortcut'))}
          className={styles.shortcut}
        >
          {shortcut}
        </kbd>
      )}
      {!compact && hits !== undefined && hits > 0 && (
        <span {...testAttrs(testPart(target, 'hits'))} className={styles.hits}>
          {hits}
        </span>
      )}
    </button>
  );
}

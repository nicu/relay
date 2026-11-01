import type { DragEvent, ReactNode } from 'react';
import { shownKey } from '../../shared/new-issue';
import type { EpicTone, StatusKind } from '../../shared/workflow';
import { Badge } from './Badge';
import { Disclosure } from './Disclosure';
import { Icon, type IconName } from './Icon';
import { StatusIcon } from './StatusIcon';
import { Swatch } from './Swatch';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './SideRow.module.css';

/** A row's part in a drag: what it can be dragged as, what it takes. */
export interface SideRowDrag {
  draggable?: boolean;
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave?: (event: DragEvent<HTMLDivElement>) => void;
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (event: DragEvent<HTMLDivElement>) => void;
}

interface SideRowProps {
  testId?: TestId;
  /**
   * `nav`: a page (icon, label, count). `issue`: an open or pinned issue
   * (status, key, title). `group`: a tab group, folding its issues.
   * `heading`: a section's quiet title, folding the section.
   */
  kind: 'nav' | 'issue' | 'group' | 'heading';
  label: string;
  icon?: IconName;
  swatch?: EpicTone;
  status?: StatusKind;
  issueKey?: string;
  /** Drawn right before `issueKey` (the issue type's icon). */
  keyLead?: ReactNode;
  /** Under a group: indented one step. */
  nested?: boolean;
  /** The page shown. */
  active?: boolean;
  /** Keyboard cursor, while the sidebar has focus. */
  focused?: boolean;
  /** Icon only (the rail); the label is the tooltip. */
  compact?: boolean;
  /** Groups and headings: folded open. A group without it has nothing to fold. */
  expanded?: boolean;
  badge?: number;
  /** A quiet count or total. */
  trailing?: ReactNode;
  /** A heading's quiet action ("Close all"). */
  action?: { label: string; onClick: () => void };
  /** Issues: a close button on hover. */
  onClose?: () => void;
  closeLabel?: string;
  /** Drag and drop (issues and the sections and groups they drop on). */
  drag?: SideRowDrag;
  /** Where a dragged issue would land: a line above or below, or into it. */
  dropHint?: 'before' | 'after' | 'into';
  /** Marks a group's row, so its editor can open beside it. */
  anchor?: string;
  /** On hover: the full text a narrow sidebar cuts (the rail: the label). */
  tooltip?: string;
}

/** One row of the sidebar's tree; it fills its slot, the tree handles clicks. */
export function SideRow({
  testId,
  kind,
  label,
  icon,
  swatch,
  status,
  issueKey,
  keyLead,
  nested,
  active,
  focused,
  compact,
  expanded,
  badge,
  trailing,
  action,
  onClose,
  closeLabel,
  drag,
  dropHint,
  anchor,
  tooltip,
}: SideRowProps) {
  // An issue row's words are its data: its key says which it is.
  const target =
    testId ??
    (kind === 'issue'
      ? deriveTestId('side-issue')
      : deriveTestId(`side-${kind}`, label));
  const className = [
    styles.row,
    styles[kind],
    nested && styles.nested,
    active && styles.active,
    focused && styles.focused,
    compact && styles.compact,
    dropHint && styles[`drop_${dropHint}`],
  ]
    .filter(Boolean)
    .join(' ');

  if (kind === 'heading') {
    if (compact) return <div className={className} aria-hidden="true" />;
    // The slot keeps the gap above the section; the box is just the title.
    return (
      <div {...testAttrs(target)} className={className} {...drag}>
        <span className={styles.headingBox}>
          <span className={styles.fold}>
            <Disclosure expanded={!!expanded} />
          </span>
          <span
            {...testAttrs(testPart(target, 'label'))}
            className={styles.headingLabel}
          >
            {icon && <Icon name={icon} size="xs" />}
            {label}
            {trailing !== undefined && (
              <span
                {...testAttrs(testPart(target, 'count'))}
                className={styles.headingCount}
              >
                {trailing}
              </span>
            )}
          </span>
          {action && (
            <button
              {...testAttrs(testPart(target, 'action'))}
              type="button"
              tabIndex={-1}
              className={styles.action}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                action.onClick();
              }}
            >
              {action.label}
            </button>
          )}
        </span>
      </div>
    );
  }

  return (
    <div
      {...testAttrs(target)}
      data-issue-key={issueKey}
      className={className}
      title={tooltip ?? (compact ? label : undefined)}
      data-tab-group={anchor}
      {...drag}
    >
      {kind === 'group' && !compact && (
        // Marked so a row that opens a page can still fold from here.
        <span className={styles.fold} data-fold="">
          {expanded !== undefined && <Disclosure expanded={expanded} />}
        </span>
      )}
      <span className={styles.lead}>
        {status ? (
          <StatusIcon kind={status} />
        ) : swatch ? (
          <Swatch tone={swatch} />
        ) : (
          icon && <Icon name={icon} size="md" />
        )}
      </span>
      {!compact && issueKey && (
        <span className={styles.keyGroup}>
          {keyLead}
          <span {...testAttrs(testPart(target, 'key'))} className={styles.key}>
            {shownKey(issueKey)}
          </span>
        </span>
      )}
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
      {!compact && onClose && (
        <button
          {...testAttrs(testPart(target, 'close'))}
          type="button"
          tabIndex={-1}
          className={styles.close}
          aria-label={closeLabel ?? `Close ${label}`}
          title={closeLabel}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
        >
          <Icon name="close" size="xs" />
        </button>
      )}
    </div>
  );
}

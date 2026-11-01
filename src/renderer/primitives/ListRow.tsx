import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './ListRow.module.css';

/**
 * The leading mark of an `entry`: an unread dot that becomes a checkbox on
 * hover, and on every row while anything is ticked.
 */
export interface RowLead {
  unread: boolean;
  /** Ticked for a bulk action. */
  checked: boolean;
  /** Something is ticked: every row shows its checkbox. */
  picking: boolean;
  /** `range`: Shift-click, tick from the last ticked row to this one. */
  onToggleCheck: (range: boolean) => void;
  /** Accessible name of the checkbox (`Select ONE-2318`). */
  label?: string;
}

interface ListRowProps {
  testId?: TestId;
  /**
   * `item`: a 38px issue row. `group`: a 34px group header on the region tone.
   * `entry`: a two-line inbox entry, top-aligned, with a selection bar.
   * `head`: column titles over `item` rows, aligned with them, on the area
   * tone. `column`: a group header heading a board's column, on the column's
   * surface; it has no slot to fill, so it sets its own height.
   */
  tone?: 'item' | 'group' | 'entry' | 'head' | 'column';
  /** Drawn quieter (snoozed entries). */
  dim?: boolean;
  /** `entry` rows: the unread dot / checkbox on the left. */
  lead?: RowLead;
  /** The open item (`entry`) or a selected row (`item`). */
  selected?: boolean;
  /** Keyboard cursor, shown while the list has focus. */
  focused?: boolean;
  children: ReactNode;
}

/** The surface of one row in a virtual list or tree. Fills its slot. */
export function ListRow({
  testId,
  tone = 'item',
  selected,
  focused,
  dim,
  lead,
  children,
}: ListRowProps) {
  const target = testId ?? deriveTestId('list-row', tone);
  const className = [
    styles.row,
    styles[tone],
    dim && styles.dim,
    lead?.checked && styles.checked,
    lead?.picking && styles.picking,
    selected && styles.selected,
    focused && styles.focused,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(target)} className={className}>
      {lead && (
        <span className={styles.lead}>
          <span
            {...testAttrs(lead.unread ? testPart(target, 'unread') : undefined)}
            className={
              lead.unread ? `${styles.dot} ${styles.unread}` : styles.dot
            }
          />
          <button
            {...testAttrs(testPart(target, 'check'))}
            type="button"
            role="checkbox"
            aria-checked={lead.checked}
            aria-label={lead.label ?? 'Select'}
            tabIndex={-1}
            className={styles.check}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              lead.onToggleCheck(event.shiftKey);
            }}
          >
            {lead.checked && <Icon name="check" size="xs" />}
          </button>
        </span>
      )}
      {children}
    </div>
  );
}

import type { ReactNode } from 'react';
import { Icon } from './Icon';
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
  /**
   * `item`: a 38px issue row. `group`: a 34px group header on the region tone.
   * `entry`: a two-line inbox entry, top-aligned, with a selection bar.
   * `head`: column titles over `item` rows, aligned with them, on the area
   * tone.
   */
  tone?: 'item' | 'group' | 'entry' | 'head';
  /** Drawn quieter (snoozed entries). */
  dim?: boolean;
  /** Left out of an action (a dry run row): everything but the lead fades. */
  excluded?: boolean;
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
  tone = 'item',
  selected,
  focused,
  dim,
  excluded,
  lead,
  children,
}: ListRowProps) {
  const className = [
    styles.row,
    styles[tone],
    dim && styles.dim,
    excluded && styles.excluded,
    lead?.checked && styles.checked,
    lead?.picking && styles.picking,
    selected && styles.selected,
    focused && styles.focused,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={className}>
      {lead && (
        <span className={styles.lead}>
          <span
            className={
              lead.unread ? `${styles.dot} ${styles.unread}` : styles.dot
            }
          />
          <button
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

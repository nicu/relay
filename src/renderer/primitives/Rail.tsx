import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './Rail.module.css';

/** A heading button of a rail section ("Open all", "+"), or a row's. */
export interface RailAction {
  label: string;
  /** Icon-only when set; `label` becomes the tooltip. */
  icon?: IconName;
  /** Tooltip ("Open all in your browser"). */
  title?: string;
  onClick: () => void;
}

/**
 * One section of the issue page's right panel: Details, Development, …
 * Without a `title`, no heading row (the Assistant context's issue card);
 * `label` names it then.
 */
export function RailSection({
  title,
  label,
  count,
  actions = [],
  children,
}: {
  title?: string;
  label?: string;
  count?: number;
  actions?: RailAction[];
  children: ReactNode;
}) {
  return (
    <section className={styles.section} aria-label={title ?? label}>
      {title !== undefined && (
        <div className={styles.heading}>
          {title}
          {count !== undefined && <span className={styles.count}>{count}</span>}
          <RailActions actions={actions} />
        </div>
      )}
      {children}
    </section>
  );
}

/** A section's or a row's buttons; a click acts on itself alone. */
function RailActions({ actions }: { actions: RailAction[] }) {
  return (
    <span className={styles.actions}>
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          className={styles.action}
          aria-label={action.icon ? action.label : undefined}
          title={action.title ?? (action.icon ? action.label : undefined)}
          onClick={(event) => {
            // Not the row's click too (a row opens what it names).
            event.stopPropagation();
            action.onClick();
          }}
        >
          {action.icon ? <Icon name={action.icon} size="sm" /> : action.label}
        </button>
      ))}
    </span>
  );
}

/** `Status   ● Changes requested`: a field's label and value. */
export function RailField({
  label,
  title,
  onClick,
  children,
}: {
  label: string;
  /** The value's tooltip when it is a button ("Change status"). */
  title?: string;
  /** Set when the value can change here: a button with a hover. */
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      {onClick ? (
        <button
          type="button"
          className={`${styles.fieldValue} ${styles.fieldButton}`}
          title={title}
          onClick={onClick}
        >
          {children}
        </button>
      ) : (
        <span className={styles.fieldValue}>{children}</span>
      )}
    </div>
  );
}

/**
 * A line in a section: a release, a branch, a PR, a link, a related issue.
 * `lead` is its glyph; `meta` trails it, quiet. Always a row of a virtual
 * list (`RailListContainer`), which handles its click, Enter and menu;
 * `focused` draws the list's cursor.
 */
export function RailItem({
  lead,
  prefix,
  prefixLead,
  label,
  mono,
  meta,
  metaMono,
  pill,
  actions,
  title,
  interactive,
  focused,
}: {
  lead?: ReactNode;
  /** Before the label, quiet and mono (an issue key). */
  prefix?: string;
  /** Drawn right before `prefix` (the issue type's icon). */
  prefixLead?: ReactNode;
  label: string;
  mono?: boolean;
  meta?: string;
  metaMono?: boolean;
  pill?: ReactNode;
  /** Buttons at its end (a suggestion's Confirm and Dismiss). */
  actions?: RailAction[];
  /** Tooltip (the URL). */
  title?: string;
  /** It opens something: hover shows it. */
  interactive?: boolean;
  /** Its list's keyboard cursor is on it. */
  focused?: boolean;
}) {
  const className = [
    styles.item,
    interactive && styles.interactive,
    focused && styles.focused,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={className} title={title}>
      {lead && <span className={styles.lead}>{lead}</span>}
      {prefix && (
        <span className={styles.prefix}>
          {prefixLead}
          <span className={`${styles.meta} ${styles.mono}`}>{prefix}</span>
        </span>
      )}
      <span className={mono ? `${styles.label} ${styles.mono}` : styles.label}>
        {label}
      </span>
      {pill}
      {meta && (
        <span
          className={metaMono ? `${styles.meta} ${styles.mono}` : styles.meta}
        >
          {meta}
        </span>
      )}
      {actions && actions.length > 0 && <RailActions actions={actions} />}
    </div>
  );
}

/** A quiet note under a section's items. */
/**
 * A group's name in a section's list (Related's `Blocked by 2`): a row of
 * the virtual list, quiet, sitting on the rows under it.
 */
export function RailGroup({ title, count }: { title: string; count: number }) {
  return (
    <div className={styles.group}>
      {title}
      <span className={styles.count}>{count}</span>
    </div>
  );
}

export function RailHint({ children }: { children: ReactNode }) {
  return <p className={styles.hint}>{children}</p>;
}

/** A release's diamond: filled once every issue in it is done. */
export function ReleaseMark({ done }: { done: boolean }) {
  return (
    <span
      className={done ? `${styles.release} ${styles.released}` : styles.release}
      role="img"
      aria-label={done ? 'All done' : 'In progress'}
    >
      <Icon name={done ? 'diamond-filled' : 'diamond-hollow'} size="sm" />
    </span>
  );
}

/**
 * A pull request's state: open, changes requested, merged, …; a field's
 * `✦ Suggestion` (`icon` leads it). The icon alone, without words, is a
 * round mark (a board card's Blocked).
 */
export function StatePill({
  tone,
  icon,
  children,
}: {
  tone: 'ok' | 'sel' | 'rev' | 'bad' | 'muted';
  icon?: IconName;
  children?: ReactNode;
}) {
  return (
    <span
      className={`${styles.pill} ${styles[`pill_${tone}`]} ${children === undefined ? styles.pillIcon : ''}`}
    >
      {icon && <Icon name={icon} size="xs" />}
      {children}
    </span>
  );
}

export type LinkBrand =
  | 'figma'
  | 'atlassian'
  | 'slack'
  | 'google'
  | 'github'
  | 'notion'
  | 'other';

/** A link's service as an 18px letter tile in the service's colour. */
export function LinkTile({
  brand,
  letter,
}: {
  brand: LinkBrand;
  letter: string;
}) {
  return (
    <span
      className={`${styles.tile} ${styles[`brand_${brand}`]}`}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}

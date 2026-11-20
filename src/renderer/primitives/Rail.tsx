import { createContext, useContext, type ReactNode } from 'react';
import { Disclosure } from './Disclosure';
import { Fold } from './Fold';
import { Icon, type IconName } from './Icon';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import { Text } from './Text';
import styles from './Rail.module.css';

/** Why a rail item is listed: its icon and words (`Mentions this`). */
export interface RailReason {
  id: string;
  icon: IconName;
  label: string;
}

/** A heading button of a rail section ("Open all", "+"). */
export interface RailAction {
  label: string;
  /** Icon-only when set; `label` becomes the tooltip. */
  icon?: IconName;
  /** Tooltip ("Open all in your browser"). */
  title?: string;
  onClick: () => void;
}

/**
 * A rail item's own button at its end (a mention's Link), with an optional
 * menu beside it (the other link types). It acts on its own: pressing it
 * never opens the row.
 */
export interface RailItemAction {
  label: string;
  /** The tooltip. */
  title?: string;
  onClick: () => void;
  /** Opens the menu of other ways (⌄), labelled `menuLabel`. */
  onMenu?: () => void;
  menuLabel?: string;
  /**
   * Shown on the row under the cursor (the pointer moves it) only: a list
   * whose every row has the same action shows it once, not as a column.
   */
  onFocusOnly?: boolean;
}

/** A piece of a rail item's label; `hit` is drawn strong (a mention's key). */
export interface RailRun {
  text: string;
  hit?: boolean;
}

/**
 * Which rail sections are folded, by id: given by the rail's container
 * (`useRailFolds`), so each choice outlasts the page. Without it (the
 * Assistant context's card) no section folds.
 */
export interface RailFolds {
  /** Whether section `id` is folded; `byDefault` until someone chose. */
  folded: (id: string, byDefault: boolean) => boolean;
  toggle: (id: string, byDefault: boolean) => void;
}

export const RailFoldsContext = createContext<RailFolds | null>(null);

/**
 * One section of the issue page's right panel: Details, Development, …
 * Without a `title`, no heading row (the Assistant context's issue card);
 * `label` names it then. Under a `RailFoldsContext` its heading folds it.
 */
export function RailSection({
  testId,
  title,
  label,
  count,
  actions = [],
  foldedByDefault = false,
  footer,
  children,
}: {
  testId?: TestId;
  title?: string;
  label?: string;
  count?: number;
  actions?: RailAction[];
  /** Folded until someone opens it (Connections). */
  foldedByDefault?: boolean;
  /** Under the items, shown even while folded (an add-a-link field). */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const target = testId ?? deriveTestId('rail-section', title ?? label);
  const folds = useContext(RailFoldsContext);
  const foldId = typeof target === 'string' ? target : target.id;
  const foldable = !!folds && title !== undefined;
  const folded = foldable && folds.folded(foldId, foldedByDefault);
  const heading = (
    <>
      <Text testId={testPart(target, 'title')} variant="sideHeading">
        {title}
      </Text>
      {count !== undefined && (
        <span
          {...testAttrs(testPart(target, 'count'))}
          className={styles.count}
        >
          {count}
        </span>
      )}
    </>
  );
  return (
    <section
      {...testAttrs(target)}
      data-folded={folded || undefined}
      className={folded ? `${styles.section} ${styles.folded}` : styles.section}
      aria-label={title ?? label}
    >
      {title !== undefined && (
        <div className={styles.heading}>
          {foldable ? (
            <button
              {...testAttrs(testPart(target, 'fold'))}
              type="button"
              className={styles.foldButton}
              aria-expanded={!folded}
              title={folded ? `Show ${title}` : `Hide ${title}`}
              onClick={() => folds.toggle(foldId, foldedByDefault)}
            >
              {heading}
              <span className={styles.fold}>
                <Disclosure expanded={!folded} />
              </span>
            </button>
          ) : (
            heading
          )}
          <span className={styles.actions}>
            {actions.map((action) => (
              <button
                {...testAttrs(testPart(target, action.label))}
                key={action.label}
                type="button"
                className={styles.action}
                aria-label={action.icon ? action.label : undefined}
                title={action.title ?? (action.icon ? action.label : undefined)}
                onClick={action.onClick}
              >
                {action.icon ? (
                  <Icon name={action.icon} size="sm" />
                ) : (
                  action.label
                )}
              </button>
            ))}
          </span>
        </div>
      )}
      <Fold open={!folded}>{children}</Fold>
      {footer}
    </section>
  );
}

/** `Status   ● Changes requested`: a field's label and value. */
export function RailField({
  testId,
  label,
  title,
  onClick,
  actions,
  children,
}: {
  testId?: TestId;
  label: string;
  /** The value's tooltip when it is a button ("Change status"). */
  title?: string;
  /** Set when the value can change here: a button with a hover. */
  onClick?: () => void;
  /** Buttons after the value (open a fix version's release). */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const target = testId ?? deriveTestId('rail-field', label);
  return (
    <div {...testAttrs(target)} className={styles.field}>
      <span
        {...testAttrs(testPart(target, 'label'))}
        className={styles.fieldLabel}
      >
        {label}
      </span>
      {onClick ? (
        <button
          {...testAttrs(testPart(target, 'value'))}
          type="button"
          className={`${styles.fieldValue} ${styles.fieldButton}`}
          title={title}
          onClick={onClick}
        >
          {children}
        </button>
      ) : (
        <span
          {...testAttrs(testPart(target, 'value'))}
          className={styles.fieldValue}
        >
          {children}
        </span>
      )}
      {actions && <span className={styles.fieldActions}>{actions}</span>}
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
  testId,
  lead,
  prefix,
  prefixLead,
  label,
  mono,
  meta,
  metaMono,
  pill,
  reasons,
  title,
  interactive,
  focused,
  selected,
  runs,
  action,
  fold,
  nested,
}: {
  testId?: TestId;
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
  /** Why it's listed, before `meta` (Connections' `Mentions this`). */
  reasons?: RailReason[];
  /** Tooltip (the URL). */
  title?: string;
  /** It opens something: hover shows it. */
  interactive?: boolean;
  /** Its list's keyboard cursor is on it. */
  focused?: boolean;
  /** Chosen: what its page is filtered by (a release). */
  selected?: boolean;
  /** The label in pieces, `hit` ones strong (`label` stays its text). */
  runs?: readonly RailRun[];
  /** Its own button at the end. */
  action?: RailItemAction;
  /** A tree's row with rows under it: its chevron, which folds them. */
  fold?: { expanded: boolean; onToggle: () => void };
  /**
   * A tree's row with nothing to fold (a leaf, or a row under another): an
   * empty slot where the chevron goes, so its glyph lines up.
   */
  nested?: boolean;
}) {
  const target = testId ?? 'rail-item';
  const className = [
    styles.item,
    interactive && styles.interactive,
    focused && styles.focused,
    selected && styles.selected,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(target)} className={className} title={title}>
      {fold && (
        <button
          {...testAttrs(testPart(target, 'fold'))}
          type="button"
          // Marked so the row's list folds it instead of opening the row.
          data-fold=""
          // The list keeps focus: → and ← fold from the keyboard.
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          className={styles.itemFold}
          aria-label={fold.expanded ? 'Hide where' : 'Show where'}
          aria-expanded={fold.expanded}
          onClick={fold.onToggle}
        >
          <Disclosure expanded={fold.expanded} />
        </button>
      )}
      {nested && <span className={styles.itemFold} aria-hidden="true" />}
      {lead && <span className={styles.lead}>{lead}</span>}
      {prefix && (
        <span className={styles.prefix}>
          {prefixLead}
          <span
            {...testAttrs(testPart(target, 'prefix'))}
            className={`${styles.meta} ${styles.mono}`}
          >
            {prefix}
          </span>
        </span>
      )}
      <span
        {...testAttrs(testPart(target, 'label'))}
        className={mono ? `${styles.label} ${styles.mono}` : styles.label}
        title={runs && !title ? label : undefined}
      >
        {runs
          ? runs.map((run, index) =>
              run.hit ? (
                <strong key={index} className={styles.hit}>
                  {run.text}
                </strong>
              ) : (
                run.text
              ),
            )
          : label}
      </span>
      {pill}
      {reasons && reasons.length > 0 && (
        <span
          {...testAttrs(testPart(target, 'reasons'))}
          className={styles.reasons}
        >
          {reasons.map((reason) => (
            <span
              key={reason.id}
              {...testAttrs(testPart(target, 'reason'))}
              data-reason={reason.id}
              className={styles.reason}
            >
              <Icon name={reason.icon} size="sm" />
              {reason.label}
            </span>
          ))}
        </span>
      )}
      {meta && (
        <span
          {...testAttrs(testPart(target, 'meta'))}
          className={metaMono ? `${styles.meta} ${styles.mono}` : styles.meta}
        >
          {meta}
        </span>
      )}
      {action && (
        <span
          className={
            action.onFocusOnly
              ? `${styles.itemActions} ${styles.onFocusOnly}`
              : styles.itemActions
          }
          // Its own buttons: pressing one never opens the row.
          onMouseDown={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.stopPropagation()}
        >
          <button
            {...testAttrs(testPart(target, action.label))}
            type="button"
            className={styles.itemAction}
            title={action.title}
            onClick={action.onClick}
          >
            {action.label}
          </button>
          {action.onMenu && (
            <button
              {...testAttrs(
                testPart(target, action.menuLabel ?? `${action.label} as`),
              )}
              type="button"
              className={`${styles.itemAction} ${styles.itemActionMenu}`}
              aria-label={action.menuLabel ?? `${action.label} as`}
              title={action.menuLabel ?? `${action.label} as`}
              onClick={action.onMenu}
            >
              <Icon name="chevron-down" size="xs" />
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** A quiet note under a section's items. */
/**
 * A group's name in a section's list (Related's `Blocked by 2`): a row of
 * the virtual list, quiet, sitting on the rows under it.
 */
export function RailGroup({
  testId,
  title,
  count,
}: {
  testId?: TestId;
  title: string;
  count: number;
}) {
  const target = testId ?? deriveTestId('rail-group', title);
  return (
    <div {...testAttrs(target)} className={styles.group}>
      {title}
      <span {...testAttrs(testPart(target, 'count'))} className={styles.count}>
        {count}
      </span>
    </div>
  );
}

export function RailHint({
  testId,
  children,
}: {
  testId?: TestId;
  children: ReactNode;
}) {
  return (
    <p {...testAttrs(testId, 'rail-hint')} className={styles.hint}>
      {children}
    </p>
  );
}

/** A release's diamond: filled once every issue in it is done. */
export function ReleaseMark({
  testId,
  done,
}: {
  testId?: TestId;
  done: boolean;
}) {
  return (
    <span
      {...testAttrs(testId, 'release-mark')}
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
  testId,
  tone,
  icon,
  children,
}: {
  testId?: TestId;
  tone: 'ok' | 'sel' | 'rev' | 'bad' | 'muted';
  icon?: IconName;
  children?: ReactNode;
}) {
  return (
    <span
      {...testAttrs(testId, 'state-pill')}
      className={`${styles.pill} ${styles[`pill_${tone}`]} ${children === undefined ? styles.pillIcon : ''}`}
    >
      {icon && <Icon name={icon} size="xs" />}
      {children !== undefined && (
        <span className={styles.pillText}>{children}</span>
      )}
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

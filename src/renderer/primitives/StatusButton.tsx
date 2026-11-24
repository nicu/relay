import type { ReactNode } from 'react';
import { Spinner } from './Spinner';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './StatusButton.module.css';

/** How a status draws: see `StatusButton`'s `shape`. */
export type StatusShape = 'inline' | 'row' | 'badge' | 'dot';

/**
 * The sync status and its neighbours: a lead (a dot or an icon, or the
 * quiet `Spinner` in its place while `spin`), a label, and a count pill. Every label it can show shares one cell,
 * so it is as wide as the longest and never shifts what's beside it. A
 * button when it opens something; `tone` `strong` while offline, `fail`
 * once Jira refused a change.
 *
 * `shape`: `inline` as above; `row` fills its row, the label truncating
 * (the sidebar's footer); `badge` a pill of the lead and the count, its
 * label read only by assistive tech (`tone` `fail` tints it, `accent` too);
 * `dot` the lead alone (the sidebar's rail).
 */
export function StatusButton({
  testId,
  lead,
  spin,
  label,
  labels,
  count,
  countNoun,
  tone = 'normal',
  shape = 'inline',
  pressed,
  title,
  onClick,
}: {
  testId?: TestId;
  lead: ReactNode;
  spin?: boolean;
  label: string;
  labels: readonly string[];
  count?: number;
  /**
   * `row`: the count said in the sentence after the label, with this word
   * (`Offline · 3 waiting`) in place of the pill.
   */
  countNoun?: string;
  tone?: 'normal' | 'strong' | 'fail' | 'accent';
  shape?: StatusShape;
  /** Its popover is open. */
  pressed?: boolean;
  title?: string;
  onClick?: () => void;
}) {
  const target = testId ?? 'status-button';
  const counted = count !== undefined && count > 0;
  const className = [
    styles.status,
    shape !== 'inline' && styles[shape],
    tone !== 'normal' && styles[tone],
    pressed && styles.pressed,
    onClick && styles.pressable,
  ]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      <span className={styles.lead}>
        {spin ? <Spinner quiet label={label} /> : lead}
      </span>
      <span
        className={
          shape === 'badge' || shape === 'dot'
            ? `${styles.labels} ${styles.unseen}`
            : styles.labels
        }
      >
        {(shape === 'inline' ? labels : [label]).map((text) => (
          <span
            {...testAttrs(
              text === label ? testPart(target, 'label') : undefined,
            )}
            key={text}
            className={text === label ? undefined : styles.hidden}
            aria-hidden={text === label ? undefined : true}
          >
            {text}
            {shape === 'row' && counted && (
              <>
                {' · '}
                <span {...testAttrs(testPart(target, 'count'))}>{count}</span>
                {countNoun && ` ${countNoun}`}
              </>
            )}
          </span>
        ))}
      </span>
      {shape !== 'row' && shape !== 'dot' && counted && (
        <span
          {...testAttrs(testPart(target, 'count'))}
          className={styles.count}
        >
          {count}
        </span>
      )}
    </>
  );
  return onClick ? (
    <button
      {...testAttrs(target)}
      type="button"
      className={className}
      title={title}
      aria-expanded={pressed}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <span
      {...testAttrs(target)}
      className={className}
      role="status"
      title={title}
    >
      {content}
    </span>
  );
}

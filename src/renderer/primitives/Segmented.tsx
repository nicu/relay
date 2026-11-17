import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './Segmented.module.css';

export interface SegmentedOption<V extends string> {
  value: V;
  /** Icon-only segment; without one, the label is shown. */
  icon?: IconName;
  label: string;
  /** Before the label: an icon (`✦ Assistant`) or a mark (an epic's swatch). */
  lead?: ReactNode;
  /** The label is an issue key: the key face, in the segment's colour. */
  issueKey?: boolean;
  /** After the label: how many it holds (Search's `Issues 16`). */
  count?: number;
}

interface SegmentedProps<V extends string> {
  testId?: TestId;
  options: readonly SegmentedOption<V>[];
  value: V;
  label: string;
  /** Stretch the labels track to the full width (popover fields). */
  fill?: boolean;
  onChange: (value: V) => void;
}

/**
 * One-of-several switch (Inbox's `All | Unread`, the side panel's
 * `Details | ✦ Assistant`, Search's kinds): a track with the chosen segment
 * raised. A segment shows its icon (list / board) or its label, after its
 * lead, and a count after it when given.
 */
export function Segmented<V extends string>({
  testId,
  options,
  value,
  label,
  fill,
  onChange,
}: SegmentedProps<V>) {
  const target = testId ?? deriveTestId('segmented', label);
  return (
    <div
      {...testAttrs(target)}
      // One option is no choice: it reads as a title, not a switch.
      className={[
        styles.group,
        fill && styles.fill,
        options.length === 1 && styles.single,
      ]
        .filter(Boolean)
        .join(' ')}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          {...testAttrs(testPart(target, option.value))}
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          aria-label={option.icon ? option.label : undefined}
          title={option.icon || fill ? option.label : undefined}
          data-icon={option.icon}
          className={[
            styles.segment,
            option.icon && styles.icon,
            option.value === value && styles.on,
          ]
            .filter(Boolean)
            .join(' ')}
          onClick={() => onChange(option.value)}
        >
          {option.icon ? (
            <Icon name={option.icon} size="sm" />
          ) : (
            <>
              {option.lead}
              {option.issueKey ? (
                <Text variant="issueKey">{option.label}</Text>
              ) : (
                <span className={styles.label}>{option.label}</span>
              )}
              {option.count !== undefined && (
                <Text
                  testId={testPart(testPart(target, option.value), 'count')}
                  variant="count"
                >
                  {option.count}
                </Text>
              )}
            </>
          )}
        </button>
      ))}
    </div>
  );
}

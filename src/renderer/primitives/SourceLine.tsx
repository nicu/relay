import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './SourceLine.module.css';

/**
 * What an answer rests on, a quiet line under it: `⊸ Based on 1 new
 * commit and 2 comments · Show`. `onShow` unfolds the detail (`shown`).
 */
export function SourceLine({
  testId,
  icon = 'commit',
  shown,
  onShow,
  children,
}: {
  testId?: TestId;
  icon?: IconName;
  shown?: boolean;
  onShow?: () => void;
  children: ReactNode;
}) {
  const target = testId ?? 'source-line';
  return (
    <span {...testAttrs(target)} className={styles.line}>
      <Icon name={icon} size="xs" />
      <span {...testAttrs(testPart(target, 'text'))} className={styles.text}>
        {children}
      </span>
      {onShow && (
        <button
          {...testAttrs(testPart(target, 'show'))}
          type="button"
          className={styles.show}
          aria-expanded={!!shown}
          onClick={onShow}
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      )}
    </span>
  );
}

/** A code token in a sources line: a branch, a commit hash. */
export function SourceCode({ children }: { children: ReactNode }) {
  return <code className={styles.code}>{children}</code>;
}

/**
 * An answer card's sources row (reference/assistant-current §2): one line,
 * mono and faint, each part with its icon (`⑂ feature/PAY-12 · ⊸ 2 commits
 * · 🗎 6 files`). The first part (the branch) gives way first, cut with an
 * ellipsis. `plain`: a sentence (`Based on the issue and comments`), in the
 * text face.
 */
export function SourceRow({
  testId,
  items,
  plain,
}: {
  testId?: TestId;
  items: { icon: IconName; text: string }[];
  plain?: boolean;
}) {
  const target = testId ?? 'source-row';
  return (
    <span
      {...testAttrs(target)}
      className={plain ? `${styles.row} ${styles.plain}` : styles.row}
    >
      {items.map((item) => (
        <span key={item.text} className={styles.item}>
          <Icon name={item.icon} size="xs" />
          <span
            {...testAttrs(testPart(target, 'item'))}
            className={styles.itemText}
          >
            {item.text}
          </span>
        </span>
      ))}
    </span>
  );
}

import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './SourceLine.module.css';

/**
 * What an answer rests on, a quiet line under it: `⊸ Based on 1 new
 * commit and 2 comments · Show`. `onShow` unfolds the detail (`shown`).
 */
export function SourceLine({
  icon = 'commit',
  shown,
  onShow,
  children,
}: {
  icon?: IconName;
  shown?: boolean;
  onShow?: () => void;
  children: ReactNode;
}) {
  return (
    <span className={styles.line}>
      <Icon name={icon} size="xs" />
      <span className={styles.text}>{children}</span>
      {onShow && (
        <button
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
  items,
  plain,
}: {
  items: { icon: IconName; text: string }[];
  plain?: boolean;
}) {
  return (
    <span className={plain ? `${styles.row} ${styles.plain}` : styles.row}>
      {items.map((item) => (
        <span key={item.text} className={styles.item}>
          <Icon name={item.icon} size="xs" />
          <span className={styles.itemText}>{item.text}</span>
        </span>
      ))}
    </span>
  );
}

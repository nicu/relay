import { Icon, Pressable, Text } from '../primitives';
import styles from './PeekCrumbPresenter.module.css';

/**
 * A peek's way back over a page's rail (docs/ui-structure.md › Page
 * layouts): `‹ Release 4.2 › PAY-12`. The page's name closes the peek.
 */
export function PeekCrumbPresenter({
  page,
  issueLabel,
  onBack,
}: {
  /** The page under it (`Release 4.2`, `Epic PAY-776`). */
  page: string;
  /** The issue peeked: its key, or `New` for a draft. */
  issueLabel: string;
  onBack: () => void;
}) {
  return (
    <nav
      data-testid="peek-crumb"
      className={styles.crumbs}
      aria-label="Breadcrumb"
    >
      <Pressable
        testId="peek-crumb-back"
        className={styles.back}
        title={`Back to ${page}`}
        onClick={onBack}
      >
        <Icon name="back" size="xs" />
        <span className={styles.name}>
          <Text testId="peek-crumb-page" variant="meta" truncate>
            {page}
          </Text>
        </span>
      </Pressable>
      <span className={styles.fixed} aria-hidden="true">
        <Icon name="chevron" size="xs" />
      </span>
      <span className={styles.fixed}>
        <Text testId="peek-crumb-key" variant="issueKey">
          {issueLabel}
        </Text>
      </span>
    </nav>
  );
}

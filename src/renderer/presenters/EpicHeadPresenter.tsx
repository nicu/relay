import type { EpicTone } from '../../shared/workflow';
import { IssueTypeIcon, Text, type IssueLinkActions } from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import styles from './EpicHeadPresenter.module.css';

/**
 * An epic page's title (two lines at most), its ⚡ on a tile of the epic's
 * colour, over the description's first paragraph, cut to a few lines.
 */
export function EpicHeadPresenter({
  title,
  tone,
  summary,
  linkFor,
}: {
  title: string;
  tone: EpicTone;
  /** Plain text; '' for none. */
  summary: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
}) {
  return (
    <div className={styles.head}>
      <span className={styles.title}>
        <IssueTypeIcon kind="epic" label="Epic" tone={tone} size="lg" tile />
        <h1 className={styles.name}>
          <Text variant="page">{title}</Text>
        </h1>
      </span>
      {summary && (
        <p className={styles.summary}>
          <Text variant="lead">
            <LinkedTextPresenter text={summary} linkFor={linkFor} />
          </Text>
        </p>
      )}
    </div>
  );
}

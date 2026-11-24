import type { EpicTone } from '../../shared/workflow';
import {
  IssueTypeIcon,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import styles from './PageHeadPresenter.module.css';

/**
 * An epic page's title (two lines at most), its ⚡ on a tile of the epic's
 * colour, over the description's first paragraph, cut to a few lines. A
 * project's page has the same head, with its board mark and its figures.
 */
export function PageHeadPresenter({
  title,
  tone,
  mark,
  summary,
  linkFor,
}: {
  title: string;
  /** The epic's colour (an epic's head). */
  tone?: EpicTone;
  /** A project's or a release's head: its mark, not the epic's ⚡. */
  mark?: 'board' | 'release';
  /** Plain text; '' for none. */
  summary: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
}) {
  return (
    <div data-testid="epic-header" className={styles.head}>
      <span className={styles.title}>
        {mark ? (
          <ToneIcon name={mark} tone="sel" size="md" />
        ) : (
          <IssueTypeIcon
            testId="epic-header-icon"
            kind="epic"
            label="Epic"
            tone={tone}
            size="md"
            tile
          />
        )}
        <h1 className={styles.name}>
          <Text testId="epic-title" variant="page">
            {title}
          </Text>
        </h1>
      </span>
      {summary && (
        <p className={styles.summary}>
          <Text testId="epic-summary" variant="lead">
            <LinkedTextPresenter text={summary} linkFor={linkFor} />
          </Text>
        </p>
      )}
    </div>
  );
}

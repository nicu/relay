import { Avatar, Text, type IssueLinkActions } from '../primitives';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './IssueCommentPresenter.module.css';

interface IssueCommentPresenterProps {
  author: string;
  avatarUrl?: string;
  /** "2h", "Mon". */
  time: string;
  edited?: boolean;
  /** Markdown. */
  body: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
}

/** One comment of an issue's thread: who, when, and what they wrote. */
export function IssueCommentPresenter({
  author,
  avatarUrl,
  time,
  edited,
  body,
  linkFor,
  onOpenUrl,
}: IssueCommentPresenterProps) {
  return (
    <article className={styles.comment} aria-label={`${author}, ${time}`}>
      <Avatar name={author} src={avatarUrl} size="sm" />
      <div className={styles.body}>
        <span className={styles.line}>
          <span className={styles.author}>
            <Text variant="body" truncate>
              {author}
            </Text>
          </span>
          <Text variant="age">{edited ? `${time} · edited` : time}</Text>
        </span>
        {body ? (
          <MarkdownPresenter
            text={body}
            linkFor={linkFor}
            onOpenUrl={onOpenUrl}
            boxed
          />
        ) : (
          <Text variant="detailMuted">(empty)</Text>
        )}
      </div>
    </article>
  );
}

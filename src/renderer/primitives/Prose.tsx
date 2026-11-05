import { createContext, type ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Prose.module.css';

/**
 * Rendered Markdown (a description, a comment): its type, spacing and the
 * look of every block. `boxed` draws it on a raised box, like a quote;
 * `plain` keeps the line breaks of plain text.
 */
export function Prose({
  testId,
  boxed,
  plain,
  children,
}: {
  testId?: TestId;
  boxed?: boolean;
  plain?: boolean;
  children: ReactNode;
}) {
  const className = [styles.prose, boxed && styles.boxed, plain && styles.plain]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(testId, 'prose')} className={className}>
      <div className={styles.content}>{children}</div>
    </div>
  );
}

export function ProseParagraph({ children }: { children: ReactNode }) {
  return <p className={styles.paragraph}>{children}</p>;
}

export function ProseHeading({
  level,
  children,
}: {
  level: number;
  children: ReactNode;
}) {
  const Tag = level <= 1 ? 'h3' : level === 2 ? 'h4' : 'h5';
  return (
    <Tag className={`${styles.heading} ${level <= 2 ? styles.major : ''}`}>
      {children}
    </Tag>
  );
}

export function ProseList({
  ordered,
  start,
  children,
}: {
  ordered: boolean;
  start?: number;
  children: ReactNode;
}) {
  return ordered ? (
    <ol className={styles.list} start={start}>
      {children}
    </ol>
  ) : (
    <ul className={styles.list}>{children}</ul>
  );
}

/** A list item; a task item shows its box, ticked when done. */
export function ProseItem({
  task,
  children,
}: {
  task?: boolean;
  children: ReactNode;
}) {
  if (task === undefined) return <li className={styles.item}>{children}</li>;
  return (
    <li className={`${styles.item} ${styles.task}`}>
      <span
        className={`${styles.box} ${task ? styles.done : ''}`}
        role="img"
        aria-label={task ? 'Done' : 'Not done'}
      />
      <div className={styles.taskBody}>{children}</div>
    </li>
  );
}

export function ProseQuote({ children }: { children: ReactNode }) {
  return <blockquote className={styles.quote}>{children}</blockquote>;
}

export function ProseRule() {
  return <hr className={styles.rule} />;
}

export function ProseCodeBlock({
  language,
  children,
}: {
  language?: string;
  children: string;
}) {
  return (
    <pre className={styles.codeBlock} data-language={language || undefined}>
      <code>{children}</code>
    </pre>
  );
}

export function ProseCode({ children }: { children: string }) {
  return <code className={styles.code}>{children}</code>;
}

export function ProseStrong({ children }: { children: ReactNode }) {
  return <strong className={styles.strong}>{children}</strong>;
}

export function ProseUnderline({ children }: { children: ReactNode }) {
  return <u className={styles.underline}>{children}</u>;
}

export function ProseEm({ children }: { children: ReactNode }) {
  return <em>{children}</em>;
}

/**
 * The names of everyone Relay knows, for where an `@Name` written in text
 * ends (`mentionName`); provided once per window.
 */
export const MentionNamesContext = createContext<readonly string[]>([]);

/** A person `@`-mentioned: their name on a tint, as in the editor. */
export function ProseMention({
  testId,
  children,
}: {
  testId?: TestId;
  children: ReactNode;
}) {
  return (
    <span {...testAttrs(testId, 'prose-mention')} className={styles.mention}>
      {children}
    </span>
  );
}

/** The mention's class, for the editor's own mention nodes. */
export const proseMentionClass = styles.mention;

/**
 * A small inline token from Jira's rich text (a status lozenge, a date):
 * quiet, or tinted by a status tone.
 */
export function ProseChip({
  testId,
  tone,
  title,
  children,
}: {
  testId?: TestId;
  tone?: 'ok' | 'turn' | 'bad' | 'rev' | 'info';
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      {...testAttrs(testId, 'prose-chip')}
      className={`${styles.chip} ${tone ? styles[tone] : ''}`}
      title={title}
    >
      {children}
    </span>
  );
}

export function ProseDel({ children }: { children: ReactNode }) {
  return <del className={styles.del}>{children}</del>;
}

/**
 * A web link from Jira content. It has no `href`, so middle-click, ⌘-click,
 * dragging or "open in new window" can never navigate the app: the only way
 * out is `onOpen` (click or Enter), which the caller sends through the
 * `app.openExternal` command. The URL shows in its tooltip; `target` (its
 * host, when the text could mislead) shows muted after it.
 */
export function ProseLink({
  testId,
  url,
  target,
  onOpen,
  children,
}: {
  testId?: TestId;
  url: string;
  target?: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  const link = (
    <span
      {...testAttrs(testId, 'prose-link')}
      role="link"
      tabIndex={0}
      className={styles.link}
      title={url}
      draggable={false}
      onMouseDown={(event) => event.button === 0 && event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.button === 0) onOpen();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        event.stopPropagation();
        onOpen();
      }}
    >
      {children}
    </span>
  );
  if (!target) return link;
  return (
    <>
      {link}
      <span className={styles.linkTarget}> ({target})</span>
    </>
  );
}

export function ProseTable({
  header,
  rows,
}: {
  header: ReactNode[];
  rows: ReactNode[][];
}) {
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            {header.map((cell, index) => (
              <th key={index} className={styles.cell}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {header.map((_, column) => (
                <td key={column} className={styles.cell}>
                  {row[column]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

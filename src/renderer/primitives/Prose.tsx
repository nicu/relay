import type { ReactNode, Ref } from 'react';
import styles from './Prose.module.css';

/**
 * Rendered Markdown (a description, a comment): its type, spacing and the
 * look of every block. `boxed` draws it on a raised box, like a quote;
 * `clamped` cuts it to a few lines that fade out.
 */
export function Prose({
  boxed,
  clamped,
  contentRef,
  children,
}: {
  boxed?: boolean;
  clamped?: boolean;
  /** The unclamped content, to measure whether it overflows. */
  contentRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const className = [
    styles.prose,
    boxed && styles.boxed,
    clamped && styles.clamped,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={className}>
      <div ref={contentRef} className={styles.content}>
        {children}
      </div>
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

export function ProseEm({ children }: { children: ReactNode }) {
  return <em>{children}</em>;
}

export function ProseDel({ children }: { children: ReactNode }) {
  return <del className={styles.del}>{children}</del>;
}

/**
 * A web link from Jira content. It has no `href`, so middle-click, ⌘-click,
 * dragging or "open in new window" can never navigate the app: the only way
 * out is `onOpen` (click or Enter), which the caller sends through the
 * `app.openExternal` command. The URL shows in its tooltip.
 */
export function ProseLink({
  url,
  onOpen,
  children,
}: {
  url: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <span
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

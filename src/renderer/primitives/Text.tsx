import type { MouseEvent, ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Text.module.css';

export type TextVariant =
  | 'display'
  | 'page'
  | 'title'
  | 'heading'
  | 'body'
  | 'meta'
  | 'status'
  | 'code'
  | 'label'
  | 'subtitle'
  | 'lead'
  | 'detail'
  | 'detailMuted'
  | 'detailFaint'
  | 'mono'
  /** A measure's headline figure (`6.4 s`): large, mono. */
  | 'figure'
  /** Its note beside it (`median`), in the accent's ink. */
  | 'figureNote'
  | 'error'
  | 'windowTitle'
  | 'viewTitle'
  | 'count'
  | 'groupTitle'
  | 'rowTitle'
  | 'cardTitle'
  | 'issueKey'
  | 'issueKeyInText'
  | 'age'
  | 'sideHeading'
  | 'dayLabel'
  | 'dayLabelToday'
  | 'hourLabel'
  | 'total'
  | 'blockKey'
  | 'blockTitle'
  | 'blockMeta'
  | 'entryTitle'
  | 'entryTitleUnread'
  | 'entryActor'
  | 'entryText'
  | 'entryAge';

interface TextProps {
  testId?: TestId;
  variant?: TextVariant;
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'p';
  /** One line, cut with an ellipsis; when it's cut, hovering shows it all. */
  truncate?: boolean;
  children: ReactNode;
}

export function Text({
  testId,
  variant = 'body',
  as: Tag = 'span',
  truncate,
  children,
}: TextProps) {
  const className = [styles.text, styles[variant], truncate && styles.truncate]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag
      {...testAttrs(testId)}
      className={className}
      onMouseEnter={truncate ? showCutText : undefined}
    >
      {children}
    </Tag>
  );
}

/** A truncated text's tooltip: the whole text, only while it's cut. */
export function showCutText(event: MouseEvent<HTMLElement>) {
  const element = event.currentTarget;
  if (element.scrollWidth > element.clientWidth) {
    element.title = element.textContent ?? '';
  } else element.removeAttribute('title');
}

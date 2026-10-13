import type { ReactNode } from 'react';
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
  | 'error'
  | 'windowTitle'
  | 'viewTitle'
  | 'count'
  | 'groupTitle'
  | 'rowTitle'
  | 'cardTitle'
  | 'issueKey'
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
  variant?: TextVariant;
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'p';
  /** One line, cut with an ellipsis. */
  truncate?: boolean;
  children: ReactNode;
}

export function Text({
  variant = 'body',
  as: Tag = 'span',
  truncate,
  children,
}: TextProps) {
  const className = [styles.text, styles[variant], truncate && styles.truncate]
    .filter(Boolean)
    .join(' ');
  return <Tag className={className}>{children}</Tag>;
}

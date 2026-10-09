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
  | 'label';

interface TextProps {
  variant?: TextVariant;
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'p';
  children: ReactNode;
}

export function Text({
  variant = 'body',
  as: Tag = 'span',
  children,
}: TextProps) {
  return <Tag className={`${styles.text} ${styles[variant]}`}>{children}</Tag>;
}

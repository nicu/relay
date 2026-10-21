import type { ReactNode } from 'react';
import { ISSUE_KEY_SOURCE } from '../../shared/issue-key';
import {
  IssueLink,
  ProseMention,
  PullRequestLink,
  type IssueLinkActions,
} from '../primitives';
import { IssueKeyPresenter, type IssueRefView } from './IssueKeyPresenter';

/**
 * Jira keys (`ONE-2318`), pull-request references (`PR #1490`) and
 * `@Full Name` mentions (up to three capitalised words, as Jira writes a
 * mention in text: `Ana`, not `BE`; not an e-mail address).
 */
const NAME = String.raw`\p{Lu}\p{Ll}[\p{L}'’-]*`;
const REFERENCE = new RegExp(
  String.raw`\b(${ISSUE_KEY_SOURCE})\b|\b(PR #(\d+))\b|(?<![\w@.])(@${NAME}(?: ${NAME}){0,2})`,
  'gu',
);

/** Where a pull request goes and what opening it does. */
export interface PullRequestTarget {
  href: string;
  onOpen: () => void;
}

export interface LinkedTextProps {
  text: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /**
   * `inline` (accent, focusable) inside sentences and comments; `quiet`
   * (inherits colour, out of the tab order) in rows, whose own menu covers it.
   */
  variant?: 'quiet' | 'inline';
  /** Override the variant's default tab-order behaviour. */
  focusable?: boolean;
  /** The PR behind `PR #n`; without it, PR references are styled but inert. */
  pullRequestFor?: (number: number) => PullRequestTarget | undefined;
  /**
   * `@Full Name` runs drawn as a comment draws a mention (rich text, where
   * Jira's mentions arrive as words); elsewhere they stay plain.
   */
  mentions?: boolean;
  /**
   * Keys drawn as rows draw them (status and type icons, the key face), not
   * as accent links: an Assistant answer, where keys name issues to look at.
   */
  issueRef?: (key: string) => IssueRefView | undefined;
}

/**
 * Plain text with every Jira key and `PR #n` in it turned into a link, and,
 * with `mentions`, every `@Full Name` drawn as a mention.
 */
export function LinkedTextPresenter({
  text,
  linkFor,
  variant = 'inline',
  focusable = variant === 'inline',
  pullRequestFor,
  mentions,
  issueRef,
}: LinkedTextProps) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(REFERENCE)) {
    const index = match.index;
    if (index > last) parts.push(text.slice(last, index));
    const [whole, key, pr, number, person] = match;
    if (key && issueRef) {
      parts.push(
        <IssueKeyPresenter
          key={index}
          issueKey={key}
          keyLink={linkFor(key)}
          {...issueRef(key)}
        />,
      );
    } else if (key) {
      parts.push(
        <IssueLink
          key={index}
          issueKey={key}
          variant={variant}
          focusable={focusable}
          {...linkFor(key)}
        />,
      );
    } else if (pr) {
      const target = pullRequestFor?.(Number(number));
      parts.push(
        <PullRequestLink
          key={index}
          label={pr}
          href={target?.href}
          onOpen={target?.onOpen}
          variant={variant}
          focusable={focusable}
        />,
      );
    } else if (person) {
      parts.push(
        mentions ? <ProseMention key={index}>{person}</ProseMention> : person,
      );
    }
    last = index + whole.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

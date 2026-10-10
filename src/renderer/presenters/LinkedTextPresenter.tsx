import type { ReactNode } from 'react';
import {
  IssueLink,
  PullRequestLink,
  type IssueLinkActions,
} from '../primitives';

/** Jira keys (`ONE-2318`) and pull-request references (`PR #1490`). */
const REFERENCE = /\b([A-Z][A-Z0-9]+-\d+)\b|\b(PR #(\d+))\b/g;
const ISSUE_KEY = /^[A-Z][A-Z0-9]+-\d+$/;

/** Whether a label is a Jira key (and not, say, `Worklog`). */
export function isIssueKey(label: string) {
  return ISSUE_KEY.test(label);
}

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
}

/** Plain text with every Jira key and `PR #n` in it turned into a link. */
export function LinkedTextPresenter({
  text,
  linkFor,
  variant = 'inline',
  focusable = variant === 'inline',
  pullRequestFor,
}: LinkedTextProps) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(REFERENCE)) {
    const index = match.index;
    if (index > last) parts.push(text.slice(last, index));
    const [whole, key, pr, number] = match;
    if (key) {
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
    }
    last = index + whole.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

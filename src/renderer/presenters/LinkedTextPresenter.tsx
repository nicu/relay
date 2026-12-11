import { useContext, type ReactNode } from 'react';
import {
  MentionNamesContext,
  ProseMention,
  PullRequestLink,
  type IssueLinkActions,
} from '../primitives';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import type { IssueRefView } from '../view-models/issueKey';
import { linkedTextParts } from '../lib/linkedText';

/** Where a pull request goes and what opening it does. */
export interface PullRequestTarget {
  href: string;
  onOpen: () => void;
}

export interface LinkedTextProps {
  text: string;
  /** `known: false`: the key's project isn't one Relay knows; it stays text. */
  linkFor: (
    key: string,
  ) => IssueLinkActions & { href: string; known?: boolean };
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
 * Plain text with every Jira key (of a known project) and `PR #n` in it
 * turned into a link, and,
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
  const names = useContext(MentionNamesContext);
  const parts: ReactNode[] = [];
  for (const part of linkedTextParts(text, mentions ? names : [])) {
    if (part.kind === 'text') {
      parts.push(part.text);
      continue;
    }
    if (part.kind === 'pullRequest') {
      const target = pullRequestFor?.(Number(part.number));
      parts.push(
        <PullRequestLink
          testId={{
            id: 'linked-text-pull-request',
            'data-pull-request': part.number,
          }}
          key={part.at}
          label={part.label}
          href={target?.href}
          onOpen={target?.onOpen}
          variant={variant}
          focusable={focusable}
        />,
      );
      continue;
    }
    if (part.kind === 'person') {
      if (!mentions) parts.push(part.whole);
      else
        parts.push(
          <ProseMention testId="linked-text-mention" key={part.at}>
            {part.name}
          </ProseMention>,
          part.rest,
        );
      continue;
    }
    const { key } = part;
    const target = linkFor(key);
    if (target.known === false) {
      parts.push(part.whole);
    } else if (issueRef) {
      parts.push(
        <IssueKeyPresenter
          key={part.at}
          issueKey={key}
          keyLink={target}
          inText
          {...issueRef(key)}
        />,
      );
    } else {
      const { known: _known, ...link } = target;
      parts.push(
        <IssueKeyPresenter
          testId="linked-text-issue"
          key={part.at}
          issueKey={key}
          keyLink={link}
          inline={variant === 'inline'}
        />,
      );
    }
  }
  return <>{parts}</>;
}

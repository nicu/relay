import type { Ref } from 'react';
import { Button, ChatDivider, Notice } from '../primitives';
import styles from './RepoQuestionPresenter.module.css';

/** What a repository question shows (reference/assistant-current §4). */
export type RepoQuestionView =
  /** `Which repository? [one-storefront ⌄] [Continue]` */
  | {
      state: 'ambiguous';
      /** The ticked repositories as the button says them. */
      picked: string;
      menuOpen: boolean;
      canContinue: boolean;
    }
  /** `No repository linked for PAY [Link… ⌄] Skip` */
  | { state: 'missing'; projectKey: string; menuOpen: boolean }
  /**
   * `⚠ No branch or commits mention PAY-12 in web, api [Choose repositories ⌄]
   * Answer from Jira only · Retry`; Continue once repositories are ticked.
   */
  | {
      state: 'notFound';
      /** "No branch or commits mention PAY-12 in web, api". */
      text: string;
      /** The ticked repositories as the button says them, or its prompt. */
      picked: string;
      menuOpen: boolean;
      canContinue: boolean;
    }
  /** `Using one-storefront · Change` */
  | { state: 'answered'; answer: string };

/**
 * A conversation's repository question: while it waits, a `Notice` with its
 * controls; answered, a system event (`Using one-storefront · Change`).
 */
export function RepoQuestionPresenter({
  view,
  pickRef,
  onPick,
  onContinue,
  onSkip,
  onChange,
  onWithoutCode,
  onRetry,
}: {
  view: RepoQuestionView;
  /** The menu button (its menu drops under it). */
  pickRef: Ref<HTMLButtonElement>;
  onPick: () => void;
  onContinue: () => void;
  onSkip: () => void;
  onChange: () => void;
  onWithoutCode: () => void;
  onRetry: () => void;
}) {
  if (view.state === 'answered') {
    return (
      <ChatDivider icon="repo" action={{ label: 'Change', onClick: onChange }}>
        {view.answer}
      </ChatDivider>
    );
  }
  const pick = (label: string) => (
    <Button
      variant="pick"
      size="xs"
      expanded={view.menuOpen}
      buttonRef={pickRef}
      onClick={onPick}
    >
      {label}
    </Button>
  );
  if (view.state === 'missing') {
    return (
      <Notice
        icon="repo"
        actions={
          <>
            {pick('Link…')}
            <Button variant="flat" size="xs" onClick={onSkip}>
              Skip
            </Button>
          </>
        }
      >
        No repository linked for {view.projectKey}
      </Notice>
    );
  }
  if (view.state === 'ambiguous') {
    return (
      <Notice
        icon="repo"
        actions={
          <>
            {pick(view.picked)}
            <Button
              variant="primary"
              size="xs"
              disabled={!view.canContinue}
              onClick={onContinue}
            >
              Continue
            </Button>
          </>
        }
      >
        Which repository?
      </Notice>
    );
  }
  // Four controls don't fit beside the sentence: they go under it.
  return (
    <div className={styles.question}>
      <Notice icon="warning" tone="warning">
        {view.text}
      </Notice>
      <span className={styles.controls}>
        {pick(view.picked)}
        {view.canContinue && (
          <Button variant="primary" size="xs" onClick={onContinue}>
            Continue
          </Button>
        )}
        <Button variant="flat" size="xs" onClick={onWithoutCode}>
          Answer from Jira only
        </Button>
        <Button variant="flat" size="xs" onClick={onRetry}>
          Retry
        </Button>
      </span>
    </div>
  );
}

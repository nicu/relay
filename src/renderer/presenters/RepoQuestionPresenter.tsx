import type { Ref } from 'react';
import { Button, ChatDivider, Notice } from '../primitives';
import type { RepoQuestionView } from '../view-models/repoQuestion';
import styles from './RepoQuestionPresenter.module.css';

/**
 * A conversation's repository question: while it waits, a `Notice` with its
 * controls; answered, a system event (`Using northwind · Change`).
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
      <ChatDivider
        testId="repo-question-answered"
        icon="repo"
        action={{ label: 'Change', onClick: onChange }}
      >
        {view.answer}
      </ChatDivider>
    );
  }
  const pick = (label: string) => (
    <Button
      testId="repo-question-pick"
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
        testId="repo-question"
        icon="repo"
        actions={
          <>
            {pick('Link…')}
            <Button
              testId="repo-question-skip"
              variant="flat"
              size="xs"
              onClick={onSkip}
            >
              Skip
            </Button>
          </>
        }
      >
        No repository linked
      </Notice>
    );
  }
  if (view.state === 'ambiguous') {
    return (
      <Notice
        testId="repo-question"
        icon="repo"
        actions={
          <>
            {pick(view.picked)}
            <Button
              testId="repo-question-continue"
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
      <Notice testId="repo-question" icon="warning" tone="warning">
        {view.text}
      </Notice>
      <span className={styles.controls}>
        {pick(view.picked)}
        {view.canContinue && (
          <Button
            testId="repo-question-continue"
            variant="primary"
            size="xs"
            onClick={onContinue}
          >
            Continue
          </Button>
        )}
        <Button
          testId="repo-question-without-code"
          variant="flat"
          size="xs"
          onClick={onWithoutCode}
        >
          Answer from Jira only
        </Button>
        <Button
          testId="repo-question-retry"
          variant="flat"
          size="xs"
          onClick={onRetry}
        >
          Retry
        </Button>
      </span>
    </div>
  );
}

import type { KeyboardEvent, Ref } from 'react';
import {
  FloatingBar,
  FloatingBarDivider,
  FloatingBarLabel,
  FloatingBarQuote,
  SearchField,
  ToolButton,
} from '../primitives';
import styles from './FindBarPresenter.module.css';

interface FindBarPresenterProps {
  inputRef: Ref<HTMLInputElement>;
  query: string;
  onQueryChange: (query: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** `3 of 12`, `No results`, or nothing before typing. */
  countLabel: string;
  /** The current match's line when the page cuts it off, else none. */
  quote: readonly { text: string; hit: boolean }[] | null;
  /** Something matched: the arrows step through it. */
  canStep: boolean;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  shortcuts: { next?: string; previous?: string; close?: string };
}

/**
 * `🔍 query  3 of 12 | ↑ ↓ ✕`: find in page, over the page's top right; under
 * it, the current match's line when the page cuts it off.
 */
export function FindBarPresenter({
  inputRef,
  query,
  onQueryChange,
  onKeyDown,
  countLabel,
  quote,
  canStep,
  onNext,
  onPrevious,
  onClose,
  shortcuts,
}: FindBarPresenterProps) {
  return (
    <FloatingBar testId="find-bar" label="Find in page">
      <span className={styles.stack}>
        <span className={styles.controls}>
          <span className={styles.field}>
            <SearchField
              testId="find-input"
              ref={inputRef}
              label="Find in page"
              placeholder="Find in page"
              value={query}
              onChange={onQueryChange}
              onKeyDown={onKeyDown}
              trailing={
                countLabel && (
                  <FloatingBarLabel testId="find-count">
                    {countLabel}
                  </FloatingBarLabel>
                )
              }
            />
          </span>
          <FloatingBarDivider />
          <ToolButton
            testId="find-previous"
            icon="chevron-up"
            label="Previous match"
            shortcut={shortcuts.previous}
            size="header"
            disabled={!canStep}
            onClick={onPrevious}
          />
          <ToolButton
            testId="find-next"
            icon="chevron-down"
            label="Next match"
            shortcut={shortcuts.next}
            size="header"
            disabled={!canStep}
            onClick={onNext}
          />
          <ToolButton
            testId="find-close"
            icon="close"
            label="Close find"
            shortcut={shortcuts.close}
            size="header"
            onClick={onClose}
          />
        </span>
        {quote && (
          // Its own width is none: the controls set the bar's.
          <span className={styles.quote}>
            <FloatingBarQuote testId="find-quote" runs={quote} />
          </span>
        )}
      </span>
    </FloatingBar>
  );
}

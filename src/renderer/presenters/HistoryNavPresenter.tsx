import type { Ref } from 'react';
import { ToolButton } from '../primitives';
import styles from './HistoryNavPresenter.module.css';

interface HistoryNavPresenterProps {
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  /** The clock before them: Recently viewed, open or not. */
  recent?: {
    open: boolean;
    buttonRef: Ref<HTMLButtonElement>;
    onOpen: () => void;
  };
  shortcuts: { back?: string; forward?: string; recent?: string };
}

/** Recently viewed, then back and forward in the shown tab. */
export function HistoryNavPresenter({
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  recent,
  shortcuts,
}: HistoryNavPresenterProps) {
  return (
    <div className={styles.history}>
      {recent && (
        <ToolButton
          testId="history-nav-recent"
          icon="clock"
          size="bar"
          label="Recently viewed"
          shortcut={shortcuts.recent}
          popup
          expanded={recent.open}
          buttonRef={recent.buttonRef}
          onClick={recent.onOpen}
        />
      )}
      <ToolButton
        testId="history-nav-back"
        icon="history-back"
        size="bar"
        label="Back"
        shortcut={shortcuts.back}
        onClick={onBack}
        disabled={!canGoBack}
      />
      <ToolButton
        testId="history-nav-forward"
        icon="history-forward"
        size="bar"
        label="Forward"
        shortcut={shortcuts.forward}
        onClick={onForward}
        disabled={!canGoForward}
      />
    </div>
  );
}

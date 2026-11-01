import { ToolButton } from '../primitives';
import styles from './HistoryNavPresenter.module.css';

interface HistoryNavPresenterProps {
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  shortcuts: { back?: string; forward?: string };
}

export function HistoryNavPresenter({
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  shortcuts,
}: HistoryNavPresenterProps) {
  return (
    <div className={styles.history}>
      <ToolButton
        testId="history-nav-back"
        icon="back"
        label="Back"
        shortcut={shortcuts.back}
        onClick={onBack}
        disabled={!canGoBack}
      />
      <ToolButton
        testId="history-nav-forward"
        icon="forward"
        label="Forward"
        shortcut={shortcuts.forward}
        onClick={onForward}
        disabled={!canGoForward}
      />
    </div>
  );
}

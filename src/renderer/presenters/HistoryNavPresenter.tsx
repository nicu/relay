import { ToolButton } from '../primitives';
import styles from './HistoryNavPresenter.module.css';

interface HistoryNavPresenterProps {
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
}

export function HistoryNavPresenter({
  canGoBack,
  canGoForward,
  onBack,
  onForward,
}: HistoryNavPresenterProps) {
  return (
    <div className={styles.history}>
      <ToolButton
        icon="back"
        label="Back"
        onClick={onBack}
        disabled={!canGoBack}
      />
      <ToolButton
        icon="forward"
        label="Forward"
        onClick={onForward}
        disabled={!canGoForward}
      />
    </div>
  );
}

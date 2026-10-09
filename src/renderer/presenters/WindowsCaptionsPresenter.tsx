import { CaptionButton } from '../primitives';
import styles from './WindowsCaptionsPresenter.module.css';

interface WindowsCaptionsPresenterProps {
  /** Windows paints the buttons via titleBarOverlay; we only hold their place. */
  ghost: boolean;
  maximized: boolean;
  /** Fixed-size dialogs show minimize and close only. */
  canMaximize?: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export function WindowsCaptionsPresenter({
  ghost,
  maximized,
  canMaximize = true,
  onMinimize,
  onToggleMaximize,
  onClose,
}: WindowsCaptionsPresenterProps) {
  if (ghost) return <div className={styles.ghost} aria-hidden="true" />;
  return (
    <div className={styles.captions}>
      <CaptionButton
        icon="caption-minimize"
        label="Minimize"
        onClick={onMinimize}
      />
      {canMaximize && (
        <CaptionButton
          icon={maximized ? 'caption-restore' : 'caption-maximize'}
          label={maximized ? 'Restore' : 'Maximize'}
          onClick={onToggleMaximize}
        />
      )}
      <CaptionButton
        icon="caption-close"
        label="Close"
        onClick={onClose}
        destructive
      />
    </div>
  );
}

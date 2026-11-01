import { RoundButton } from '../primitives';
import styles from './GnomeCaptionsPresenter.module.css';

interface GnomeCaptionsPresenterProps {
  maximized: boolean;
  /** GNOME dialogs show only close. */
  dialog?: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export function GnomeCaptionsPresenter({
  maximized,
  dialog = false,
  onMinimize,
  onToggleMaximize,
  onClose,
}: GnomeCaptionsPresenterProps) {
  return (
    <div data-testid="gnome-captions" className={styles.captions}>
      {!dialog && (
        <>
          <RoundButton
            testId="gnome-captions-minimize"
            icon="round-minimize"
            label="Minimize"
            onClick={onMinimize}
          />
          <RoundButton
            testId="gnome-captions-maximize"
            icon={maximized ? 'round-restore' : 'round-maximize'}
            label={maximized ? 'Restore' : 'Maximize'}
            onClick={onToggleMaximize}
          />
        </>
      )}
      <RoundButton
        testId="gnome-captions-close"
        icon="round-close"
        label="Close"
        onClick={onClose}
      />
    </div>
  );
}

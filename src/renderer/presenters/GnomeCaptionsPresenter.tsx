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
    <div className={styles.captions}>
      {!dialog && (
        <>
          <RoundButton
            icon="round-minimize"
            label="Minimize"
            onClick={onMinimize}
          />
          <RoundButton
            icon={maximized ? 'round-restore' : 'round-maximize'}
            label={maximized ? 'Restore' : 'Maximize'}
            onClick={onToggleMaximize}
          />
        </>
      )}
      <RoundButton icon="round-close" label="Close" onClick={onClose} />
    </div>
  );
}

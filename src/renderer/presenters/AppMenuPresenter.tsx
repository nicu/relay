import { AppMark, ToolButton } from '../primitives';
import styles from './AppMenuPresenter.module.css';

interface AppMenuPresenterProps {
  /** URL of the app icon. */
  icon: string;
  menuLabel: string;
  /** Receives the bottom-left corner of the ≡ button, in window coordinates. */
  onOpenMenu: (anchor: { x: number; y: number }) => void;
}

export function AppMenuPresenter({
  icon,
  menuLabel,
  onOpenMenu,
}: AppMenuPresenterProps) {
  return (
    <span className={styles.menu}>
      <AppMark src={icon} />
      <ToolButton
        icon="menu"
        label={menuLabel}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          onOpenMenu({ x: rect.left, y: rect.bottom });
        }}
      />
    </span>
  );
}

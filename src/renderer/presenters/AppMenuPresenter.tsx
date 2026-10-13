import { AppMark, MenuButton } from '../primitives';
import styles from './AppMenuPresenter.module.css';

interface AppMenuPresenterProps {
  /** URL of the app icon. */
  icon: string;
  menuLabel: string;
  /** Receives where the menu opens, under the ≡ button, in window coordinates. */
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
      <MenuButton icon="menu" label={menuLabel} size="md" onMenu={onOpenMenu} />
    </span>
  );
}

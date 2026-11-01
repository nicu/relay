import { AppMark, MenuButton } from '../primitives';
import styles from './AppMenuPresenter.module.css';

interface AppMenuPresenterProps {
  menuLabel: string;
  /** Receives where the menu opens, under the ≡ button, in window coordinates. */
  onOpenMenu: (anchor: { x: number; y: number }) => void;
}

export function AppMenuPresenter({
  menuLabel,
  onOpenMenu,
}: AppMenuPresenterProps) {
  return (
    <span className={styles.menu}>
      <AppMark />
      <MenuButton
        testId="app-menu-button"
        icon="menu"
        label={menuLabel}
        size="md"
        onMenu={onOpenMenu}
      />
    </span>
  );
}

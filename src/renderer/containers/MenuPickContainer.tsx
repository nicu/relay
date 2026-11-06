import {
  useMenuButton,
  type MenuEntry,
  type MenuOptions,
} from '../hooks/useContextMenu';
import { SettingsSelectPresenter } from '../presenters/SettingsSelectPresenter';

/**
 * A pick whose rows are a menu read when it opens (an issue from the `#`
 * menu's, someone from the people menu): the select's button, showing what
 * was picked, dropping that menu with its field.
 */
export function MenuPickContainer({
  label,
  shown,
  load,
}: {
  label: string;
  /** What was picked, or what to pick. */
  shown: string;
  load: () => Promise<{ entries: MenuEntry[]; options?: MenuOptions }>;
}) {
  const menu = useMenuButton();
  return (
    <SettingsSelectPresenter
      label={label}
      value={shown}
      open={menu.open}
      buttonRef={menu.buttonRef}
      onOpen={() =>
        void load().then(({ entries, options }) => menu.show(entries, options))
      }
    />
  );
}

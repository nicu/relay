import { useMenuLevel, type MenuLevelProps } from '../hooks/useMenuLevel';
import { MenuLevelPresenter } from '../presenters/MenuLevelPresenter';

/**
 * One level of a menu: its rows drawn as the palette's; the keyboard's (↑ ↓,
 * Home, End, Page Up/Down, ↵ or Space to run, → to open a submenu and ← to
 * leave it, Esc to close, Tab to close all) and the pointer's (hover opens a
 * submenu). Typing filters it.
 */
export function MenuLevelContainer(props: MenuLevelProps) {
  return <MenuLevelPresenter {...useMenuLevel(props)} />;
}

import { useCommandPalette } from '../hooks/useCommandPalette';
import { CommandPalettePresenter } from '../presenters/CommandPalettePresenter';

/**
 * The ⌘K command menu. Lists the commands that apply to the shown page's
 * selection (published with `usePaletteContext`), then global commands from
 * the catalog's `palette` fields, then local issues matching the query.
 * Every row runs a command by id after the palette closes.
 */
export function CommandPaletteContainer() {
  const { open, ...palette } = useCommandPalette();
  if (!open) return null;
  return (
    <CommandPalettePresenter
      {...palette}
      placeholder="Search, or type > for commands…"
      listId="command-palette-list"
    />
  );
}

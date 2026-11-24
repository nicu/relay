import type { CommandId, CommandParams } from '../../shared/commands';
import { commandEntry, type MenuItemEntry } from '../view-models/commandEntry';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';

/**
 * A menu's row for a command (`commandEntry`) with its shortcut, running it
 * with `params`; `extra` adds a label for a toggle's state, `enabled`, ….
 */
export function useCommandEntry() {
  const { acceleratorFor } = usePlatform();
  return <K extends CommandId>(
    id: K,
    ...[params, extra]: undefined extends CommandParams<K>
      ? [params?: CommandParams<K>, extra?: Partial<MenuItemEntry>]
      : [params: CommandParams<K>, extra?: Partial<MenuItemEntry>]
  ): MenuItemEntry =>
    commandEntry(id, () => void runCommand(id, params as CommandParams<K>), {
      accelerator: acceleratorFor(id),
      ...extra,
    });
}

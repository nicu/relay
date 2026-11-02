import { COMMANDS, type PlainCommandId } from '../../shared/commands';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';

/** A page menu's row for a command: its title or `label`, its shortcut. */
export function useCommandEntry() {
  const { acceleratorFor } = usePlatform();
  return (id: PlainCommandId, label = COMMANDS[id].title) => ({
    label,
    accelerator: acceleratorFor(id),
    run: () => void runCommand(id, undefined),
  });
}

import type {
  CommandId,
  CommandParams,
  CommandResult,
} from '../../shared/commands';

/**
 * Runs a main command that only reads (`rules.check`, `rules.saveImpact`):
 * a data hook caches its answer like a query's. Straight through the command
 * bridge, as `runCommand` sends every main-hosted command, so data/ needs
 * nothing from the UI's hooks.
 */
export function runRead<K extends CommandId>(
  id: K,
  params: CommandParams<K>,
): Promise<CommandResult<K> | undefined> {
  return window.relay.commands.run(id, params);
}

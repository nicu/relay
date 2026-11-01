import type { PaletteCall } from '../../shared/palette';
import { runCommand } from './useCommands';

/** Runs what a palette's row names, each call as the row listed it. */
export function runPaletteCalls(calls: PaletteCall[]) {
  for (const { id, params } of calls) void runCommand(id, params as never);
}

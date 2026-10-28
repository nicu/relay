import type { AppContext } from '../core/context';

/**
 * The Logs page's main side (development builds): `logs.clear`. The buffer
 * itself is `context.log` (core/dev-log.ts), there before any feature runs.
 */
export function registerDevLogs({ commands, log }: AppContext) {
  commands.handle('logs.clear', () => log.clear());
}

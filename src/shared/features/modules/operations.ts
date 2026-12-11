// Feature modules (docs/modules.md): turning one on or off. Main stores it
// in preference `modules`; every window, the menu and the MCP server follow
// the store.

import { z } from 'zod';
import { command } from '../../operations';
import { MODULE_IDS, type ModuleId } from '../../modules';

const target = z.object({
  module: z.enum(MODULE_IDS as [ModuleId, ...ModuleId[]]),
});

export const MODULE_COMMANDS = {
  /** Shows a module's pages, commands and settings. */
  'modules.enable': command({
    host: 'main',
    title: 'Turn on feature',
    effect: 'setup',
    input: target,
  }),
  /** Hides a module's pages, commands and settings; its data stays. */
  'modules.disable': command({
    host: 'main',
    title: 'Turn off feature',
    effect: 'setup',
    input: target,
  }),
};

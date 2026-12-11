// Feature modules (docs/modules.md): turning one on or off. Main stores it
// in preference `modules`; every window, the menu and the MCP server follow
// the store. ⌘K offers Turn on for each module that's off and Turn off for
// each that's on (`commandOn`), found by its name or its keywords.

import { z } from 'zod';
import { command } from '../../operations';
import { MODULE_IDS, MODULES, type ModuleId } from '../../modules';
import { ROLE_IDS, type RoleId } from '../../roles';

const target = z.object({
  module: z.enum(MODULE_IDS as [ModuleId, ...ModuleId[]]),
});

const rows = (verb: string) =>
  MODULES.map((module) => ({
    title: `${verb} ${module.title}`,
    params: { module: module.id },
    // Its own section, so ⌘K asks of each row whether it'd change anything.
    section: 'app' as const,
    keywords: `feature ${module.keywords}`,
  }));

export const MODULE_COMMANDS = {
  /** Shows a module's pages, commands and settings. */
  'modules.enable': command({
    host: 'main',
    title: 'Turn on feature',
    palette: { section: 'app', entries: rows('Turn on') },
    effect: 'setup',
    input: target,
  }),
  /**
   * How you'll use Relay (docs/modules.md › Roles): turns on what these
   * roles need, and a contractor's Invoice plugin; never turns one off.
   */
  'modules.applyRoles': command({
    host: 'main',
    title: 'Turn on features for roles',
    effect: 'setup',
    input: z.object({
      roles: z.array(z.enum(ROLE_IDS as [RoleId, ...RoleId[]])),
    }),
  }),
  /** Hides a module's pages, commands and settings; its data stays. */
  'modules.disable': command({
    host: 'main',
    title: 'Turn off feature',
    palette: { section: 'app', entries: rows('Turn off') },
    effect: 'setup',
    input: target,
  }),
};

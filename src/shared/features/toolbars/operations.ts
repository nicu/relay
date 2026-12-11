// Customize toolbar (docs/toolbars.md): a header's controls, each shown or
// kept in its ⋯. `toolbars.setHidden` changes preference `toolbars` in main,
// so MCP and plugins can too; `toolbars.customize` is the window's checklist.

import { z } from 'zod';
import { command } from '../../operations';
import { TOOLBAR_IDS, type ToolbarId } from '../../toolbars';

const toolbar = z.enum(TOOLBAR_IDS as [ToolbarId, ...ToolbarId[]]);

export const TOOLBAR_COMMANDS = {
  /** Keeps a toolbar's controls in its ⋯ (`hidden`), or shows them. */
  'toolbars.setHidden': command({
    host: 'main',
    title: 'Show or hide toolbar controls',
    input: z.object({
      toolbar,
      items: z.array(z.string()),
      hidden: z.boolean(),
    }),
  }),
  /**
   * Customize toolbar…: one toolbar's controls, a box each, ticked while it
   * shows, under Show all; it stays open as boxes change. A bar's Configure
   * toolbar… names its toolbar and the controls it draws (`items`); none
   * (⌘K): the shown page's own (`toolbarsOf`).
   */
  'toolbars.customize': command({
    host: 'window',
    title: 'Customize toolbar…',
    palette: { section: 'view', keywords: 'buttons header hide show' },
    input: z
      .object({
        toolbar: toolbar.optional(),
        items: z.array(z.string()).optional(),
      })
      .optional(),
  }),
};

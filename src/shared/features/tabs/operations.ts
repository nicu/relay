// Tabs (main; docs/commands.md › Tabs). Each changes the `tabs` store;
// the window decides what to show after. Without an id they act on the
// tab the main window shows (`nav.shown`).

import { z } from 'zod';
import { command, typed } from '../../operations';

/** Back and forward: the pages, and which one shows. */
const history = z.object({ stack: z.array(z.string()), index: z.number() });

export const TAB_COMMANDS = {
  /**
   * Opens a new tab on a page (or an issue's): an undo step from a window,
   * unless `quiet` (a window's first tab). `history`: back and forward it
   * starts with. Returns its id.
   */
  'tabs.open': command({
    host: 'main',
    title: 'Open in tab',
    input: z.object({
      page: z.string().optional(),
      key: z.string().optional(),
      pinned: z.boolean().optional(),
      history: history.nullable().optional(),
      quiet: z.boolean().optional(),
    }),
    output: typed<{ id: string }>(),
  }),
  /** Closes tabs by id, or the tabs showing these issues; none: the shown one. */
  'tabs.close': command({
    host: 'main',
    title: 'Close tab',
    palette: { section: 'tabs' },
    input: z
      .object({
        ids: z.array(z.string()).optional(),
        keys: z.array(z.string()).optional(),
      })
      .optional(),
  }),
  /**
   * Pins or unpins a tab: by id, or an issue (unpinning, every tab on it;
   * pinning, the shown tab on it, else one on it, else a new one); neither:
   * the shown one.
   */
  'tabs.setPinned': command({
    host: 'main',
    title: 'Pin',
    input: z.object({
      id: z.string().optional(),
      key: z.string().optional(),
      pinned: z.boolean(),
    }),
  }),
};

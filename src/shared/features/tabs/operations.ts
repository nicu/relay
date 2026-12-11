// Tabs (main; docs/commands.md › Tabs). Each changes the `tabs` store;
// the window decides what to show after. Without an id they act on the
// tab the main window shows (`nav.shown`).

import { z } from 'zod';
import { command, noInput, typed } from '../../operations';

/** Back and forward: the pages, and which one shows. */
const history = z.object({ stack: z.array(z.string()), index: z.number() });

export const TAB_COMMANDS = {
  /**
   * Opens a new tab on a page (or an issue's): an undo step from a window,
   * unless `quiet` (a window's first tab). `history`: back and forward it
   * starts with. Returns its id.
   */
  'tabs.open': command({
    effect: 'local',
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
  /**
   * Closes tabs by id, or the tabs showing these issues; none: the shown one.
   * Never the last: a window always has a tab.
   */
  'tabs.close': command({
    keys: 'Mod+W',
    effect: 'local',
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
    effect: 'local',
    host: 'main',
    title: 'Pin',
    input: z.object({
      id: z.string().optional(),
      key: z.string().optional(),
      pinned: z.boolean(),
    }),
  }),
  /** Shows a page in a tab, after what it showed (not an undo step). */
  'tabs.navigate': command({
    host: 'main',
    title: 'Show page in tab',
    input: z.object({ id: z.string(), page: z.string() }),
  }),
  /** Back (-1) or forward (+1) in a tab's history. */
  'tabs.step': command({
    host: 'main',
    title: 'Step tab history',
    input: z.object({
      id: z.string(),
      by: z.union([z.literal(1), z.literal(-1)]),
    }),
  }),
  /** Records a page (or an issue's) as just viewed, for Recently viewed and ⌘P. */
  'tabs.visit': command({
    host: 'main',
    title: 'Record viewed page',
    input: z.object({
      key: z.string().optional(),
      page: z.string().optional(),
    }),
  }),
  /** Closes every unpinned tab but this one. */
  'tabs.closeOthers': command({
    host: 'main',
    title: 'Close other tabs',
    palette: { section: 'tabs' },
    input: z.object({ id: z.string().optional() }).optional(),
  }),
  /** Closes every unpinned tab; none pinned, all but the shown one. */
  'tabs.closeAll': command({
    host: 'main',
    title: 'Close all tabs',
    palette: { section: 'tabs' },
    input: noInput,
  }),
  /** Moves a tab before another, or to the end of its part of the strip (a drag). */
  'tabs.move': command({
    host: 'main',
    title: 'Move tab',
    input: z.object({
      id: z.string(),
      before: z.string().nullable().optional(),
    }),
  }),
  /**
   * The tab closed last this session back where it was, with its history,
   * shown in the window that asked (⇧⌘T), as a browser does; its id, or
   * null when none is left.
   */
  'tabs.reopen': command({
    keys: 'Mod+Shift+T',
    host: 'main',
    title: 'Reopen closed tab',
    palette: { section: 'tabs' },
    input: noInput,
    output: typed<{ id: string } | null>(),
  }),
  /** An issue created in the app got its Jira key: its tabs follow it. */
  'tabs.renameIssue': command({
    host: 'main',
    title: 'Rename issue tab',
    input: z.object({ from: z.string(), to: z.string() }),
  }),
  /** Issues gone (a draft discarded): their tabs close, not as an undo step. */
  'tabs.forget': command({
    host: 'main',
    title: 'Forget issue tabs',
    input: z.object({ keys: z.array(z.string()) }),
  }),
  // Tabs (window).
  /** A new tab on the "Open to" page (⌘T, the strip's +). */
  'tabs.new': command({
    keys: 'Mod+T',
    host: 'window',
    title: 'New tab',
    palette: { section: 'tabs' },
    input: noInput,
  }),
  /** Shows a tab in this window. */
  'tabs.show': command({
    host: 'window',
    title: 'Show tab',
    input: z.object({ id: z.string() }),
  }),
  'tabs.next': command({
    keys: 'Mod+Shift+]',
    host: 'window',
    title: 'Next tab',
    palette: { section: 'tabs' },
    input: noInput,
  }),
  'tabs.previous': command({
    keys: 'Mod+Shift+[',
    host: 'window',
    title: 'Previous tab',
    palette: { section: 'tabs' },
    input: noInput,
  }),
  /**
   * Shows the strip's `n`th tab, pinned ones first (⌘1–⌘8, as a browser's:
   * `tabs.showAt#1`…`#8`); none that far: nothing.
   */
  'tabs.showAt': command({
    host: 'window',
    title: 'Show tab',
    input: z.object({ n: z.number().int().min(1) }),
  }),
  /** Shows the strip's last tab (⌘9, as a browser's). */
  'tabs.showLast': command({
    keys: 'Mod+9',
    host: 'window',
    title: 'Last tab',
    palette: { section: 'tabs' },
    input: noInput,
  }),
  /** Pins or unpins the shown tab. */
  'tabs.togglePin': command({
    keys: 'Mod+Alt+P',
    host: 'window',
    title: 'Pin/unpin tab',
    palette: { section: 'tabs' },
    input: noInput,
  }),
};

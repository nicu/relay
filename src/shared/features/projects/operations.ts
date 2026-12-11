// Pinning and hiding the sidebar's projects (shared/projects.ts ›
// ProjectArrangement): one choice for the whole app, store
// `projects.arrangement`.

import { z } from 'zod';
import { command, noInput } from '../../operations';

const input = z.object({ key: z.string() });

export const PROJECT_COMMANDS = {
  /** Puts a project first in the sidebar's Projects, after those pinned before. */
  'projects.pin': command({ host: 'main', title: 'Pin project', input }),
  'projects.unpin': command({ host: 'main', title: 'Unpin project', input }),
  /**
   * Moves a project under the sidebar's Hidden row and out of Triage; its
   * lists stop being read. Your own issues in it still show everywhere.
   */
  'projects.hide': command({ host: 'main', title: 'Hide project', input }),
  /** Brings a hidden project back to the sidebar and Triage. */
  'projects.show': command({ host: 'main', title: 'Show project', input }),
  /** Hides or shows several projects at once, one undo step (Hide all, Show all). */
  'projects.setHidden': command({
    host: 'main',
    title: 'Show or hide projects',
    input: z.object({ keys: z.array(z.string()), hidden: z.boolean() }),
  }),
  /**
   * Choose projects…: every project with a box, ticked while it shows in
   * the sidebar, and Show all / Hide all; it stays open as boxes change.
   */
  'projects.choose': command({
    host: 'window',
    title: 'Choose projects…',
    palette: { section: 'view' },
    input: noInput,
  }),
};

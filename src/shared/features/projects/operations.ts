// Pinning and hiding the sidebar's projects (shared/projects.ts ›
// ProjectArrangement): one choice for the whole app, store
// `projects.arrangement`.

import { z } from 'zod';
import { command } from '../../operations';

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
};

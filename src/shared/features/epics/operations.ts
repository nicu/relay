// An epic's page (docs/epic-page.md): its people filter and its Timeline's
// zoom, both the window's.

import { z } from 'zod';
import { command, noInput } from '../../operations';

export const EPIC_COMMANDS = {
  /**
   * On a project's page: its epics projected past their target, as a menu
   * from its toolbar's `At risk N`; one picked opens.
   */
  'epics.showAtRisk': command({
    host: 'window',
    title: 'Epics at risk…',
    palette: {
      section: 'view',
      keywords: 'project epics late risk target projected roadmap',
    },
    input: noInput,
  }),
  /** Opens the epic page's people list, to filter its issues by assignee. */
  'epics.choosePeople': command({
    // ⌥⌘F: the page's own search or filter (an epic's people, the chats).
    keys: 'Mod+Alt+F',
    host: 'window',
    title: 'Filter by person…',
    palette: {
      section: 'view',
      title: 'Filter epic by person…',
      keywords: 'assignee people team who',
    },
    input: noInput,
  }),
  /** Filters the epic page to your issues, or back to everyone's. */
  'epics.onlyMine': command({
    keys: 'Alt+M',
    host: 'window',
    title: 'Only mine',
    palette: {
      section: 'view',
      title: 'Show only my issues in epic',
      keywords: 'filter assignee me',
    },
    input: noInput,
  }),
  /** Shows every issue of the epic again. */
  'epics.clearPeople': command({
    host: 'window',
    title: 'Clear filter',
    palette: {
      section: 'view',
      title: 'Show everyone’s issues in epic',
      keywords: 'filter clear assignee people',
    },
    input: noInput,
  }),
  /** Adds someone (an account id, or `none`: unassigned) to the epic's filter, or takes them out. */
  'epics.togglePerson': command({
    host: 'window',
    title: 'Filter by person',
    input: z.object({ id: z.string() }),
  }),
  /** An epic's Timeline: zoom the Gantt in, out, or back to fit the width. */
  'timeline.zoomIn': command({
    // The Timeline's Gantt: ⌥⌘= / ⌥⌘− / ⌥⌘0 zoom the chart.
    keys: 'Mod+Alt+=',
    host: 'window',
    title: 'Zoom in on timeline',
    palette: { section: 'view' },
    input: noInput,
  }),
  'timeline.zoomOut': command({
    keys: 'Mod+Alt+-',
    host: 'window',
    title: 'Zoom out on timeline',
    palette: { section: 'view' },
    input: noInput,
  }),
  'timeline.zoomFit': command({
    keys: 'Mod+Alt+0',
    host: 'window',
    title: 'Fit timeline to width',
    palette: { section: 'view' },
    input: noInput,
  }),
  /** Scrolls a Timeline's weeks to today, zoomed to weeks when it fits the width. */
  'timeline.today': command({
    keys: 'Mod+Alt+N',
    host: 'window',
    title: 'Scroll timeline to today',
    palette: { section: 'view' },
    input: noInput,
  }),
};

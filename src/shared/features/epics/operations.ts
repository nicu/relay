// An epic's page (docs/epic-page.md): its people filter and its Timeline's
// zoom, both the window's.

import { z } from 'zod';
import { command, noInput } from '../../operations';

export const EPIC_COMMANDS = {
  /** Opens the epic page's people list, to filter its issues by assignee. */
  'epics.choosePeople': command({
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
    host: 'window',
    title: 'Zoom in on timeline',
    palette: { section: 'view' },
    input: noInput,
  }),
  'timeline.zoomOut': command({
    host: 'window',
    title: 'Zoom out on timeline',
    palette: { section: 'view' },
    input: noInput,
  }),
  'timeline.zoomFit': command({
    host: 'window',
    title: 'Fit timeline to width',
    palette: { section: 'view' },
    input: noInput,
  }),
  /** Scrolls a Timeline's weeks to today, zoomed to weeks when it fits the width. */
  'timeline.today': command({
    host: 'window',
    title: 'Scroll timeline to today',
    palette: { section: 'view' },
    input: noInput,
  }),
};

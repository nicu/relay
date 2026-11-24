// Standup notes (docs/plans/standup.md): made from the activity by query
// `standup` (shared/standup.ts), the same notes wherever they're read.
// `standup.copy` puts a day's on the clipboard as Markdown; the window shows
// them on the Activity page (`standup.show`).

import { isoDate, parseIsoDate } from '../../shared/calendar';
import { formatDay } from '../../shared/format';
import { standupMarkdown } from '../../shared/standup';
import type { AppContext } from '../core/context';
import type { Queries } from '../data/queries';

export function registerStandup(
  { commands }: AppContext,
  { queries }: { queries: Pick<Queries, 'standup'> },
) {
  // From what's stored: the Activity page and Inbox keep it current, and a
  // copy shouldn't wait for a git scan.
  commands.handle('standup.copy', async (params, origin) => {
    const date = params?.date ?? isoDate(new Date());
    const standup = queries.standup({ date }).data;
    const text = standupMarkdown(standup);
    await commands.run('app.copyText', { text }, origin.window);
    const day = formatDay(parseIsoDate(date));
    await commands.run(
      'app.toast',
      {
        message: standup.empty
          ? `Copied standup for ${day}: ${standup.empty.toLowerCase()}.`
          : `Copied standup for ${day}.`,
      },
      origin.window,
    );
    return { text };
  });
}

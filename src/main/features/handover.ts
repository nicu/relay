// The handover, any day (shared/handover.ts): query `handover` read the
// same everywhere (My work, MCP's `handover`), kept current here;
// `handover.copy` puts its comments on the clipboard as one message.

import { isoDate } from '../../shared/calendar';
import { recordTables } from '../db/tables';
import {
  defaultHandoverComments,
  handoverMessage,
} from '../../shared/handover';
import { plural } from '../../shared/format';
import type { AppContext } from '../core/context';
import type { Queries } from '../data/queries';

export function registerHandover(
  { commands, stores, db }: AppContext,
  deps: {
    queries: Pick<Queries, 'handover'>;
  },
) {
  const { queries } = deps;

  // The handover and standup read the calendar feed's days off, held in
  // memory (`calendar.feed`): windows hear it as the source `calendar`.
  // The working days are preferences, written to `settings`.
  stores.subscribe((id) => {
    if (id === 'calendar.feed') recordTables(db).mark(['calendar']);
  });

  commands.handle('handover.copy', async (params, origin) => {
    const date = params?.date ?? isoDate(new Date());
    const { data } = await queries.handover({ date });
    const comments = params?.comments ?? defaultHandoverComments(data);
    const summaries = new Map(
      [...data.waiting, ...data.onlyYou].map((item) => [
        item.key,
        item.summary,
      ]),
    );
    const text = handoverMessage(comments, summaries);
    await commands.run('app.copyText', { text }, origin.window);
    await commands.run(
      'app.toast',
      {
        message:
          comments.length > 0
            ? `Copied ${plural(comments.length, 'handover comment', 'handover comments')}`
            : 'Nothing to hand over',
      },
      origin.window,
    );
    return { text };
  });
}

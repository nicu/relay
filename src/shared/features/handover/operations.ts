// The handover (shared/handover.ts): its comments on the clipboard as one
// message.

import { z } from 'zod';
import { command, typed } from '../../operations';

export const HANDOVER_COMMANDS = {
  /**
   * Copies handover comments as one message, each under its issue (the
   * waiting issues' prefilled ones when none are given); returns the text.
   */
  'handover.copy': command({
    host: 'main',
    title: 'Copy handover',
    palette: {
      section: 'calendar',
      keywords: 'day off holiday vacation leave away waiting clipboard',
    },
    input: z
      .object({
        comments: z
          .array(z.object({ key: z.string(), body: z.string() }))
          .optional(),
        /** `YYYY-MM-DD`; default today. */
        date: z.string().optional(),
      })
      .optional(),
    output: typed<{ text: string }>(),
  }),
};

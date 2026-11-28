// The handover before the user's own day off (shared/handover.ts): the same
// list My work shows, with each issue's reasons and their evidence, and the
// comment prefilled for it. Read-only: posting stays the user's.

import { z } from 'zod';
import { isoDate } from '../../../shared/calendar';
import { handoverNotice, type HandoverIssue } from '../../../shared/handover';
import type { McpToolDef } from '../types';
import { ACTIVITY_QUERIES } from '../../../shared/features/activity/operations';
import { fieldsOf, ok, read, tool, type McpToolDeps } from './shared';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a date as YYYY-MM-DD');

const shaped = (item: HandoverIssue) => ({
  key: item.key,
  summary: item.summary,
  status: item.status.name,
  ...(item.reasons.length > 0
    ? {
        reasons: item.reasons.map((reason) => ({
          kind: reason.kind,
          label: reason.label,
          ...(reason.person ? { person: reason.person.name } : {}),
          evidence: reason.evidence,
        })),
      }
    : {}),
  ...(item.code?.branch ? { branch: item.code.branch } : {}),
  ...(item.code?.merged !== undefined ? { merged: item.code.merged } : {}),
  draft: item.draft,
});

export function handoverTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'get_handover',
      effect: 'read',
      description:
        "The handover before the user's own day off, from stored facts only. `absence` is set when `date` (today by default) is the last working day before one or more days off (their working days, days off and calendar feed; colleagues' days off aren't known): its first and last day off and the day back. `waiting`: the user's open issues others wait on, each with its `reasons` (`blocks`: it blocks someone else's open issue; `review`: someone assigned it to them while in review; `mention`: someone mentioned them since they last commented; `release`: a release it's in is due while they're off), each reason's person and evidence. `onlyYou`: the rest of their open issues. Each has its branch and whether it's merged when known, and `draft`, a comment prefilled from those facts ending in `Left: ` for what's left. Nothing is posted.",
      input: fieldsOf(ACTIVITY_QUERIES.handover, {
        date: day
          .optional()
          .describe(
            'The last working day to hand over on, as YYYY-MM-DD (default: today).',
          ),
      }),
      run: async (args) => {
        const date = args.date ?? isoDate(new Date());
        const { data } = await read(deps, 'handover', { date });
        return ok({
          date,
          absence: data.absence,
          ...(handoverNotice(data) ? { notice: handoverNotice(data) } : {}),
          people: data.people.map((person) => person.name),
          waiting: data.waiting.map(shaped),
          onlyYou: data.onlyYou.map(shaped),
        });
      },
    }),
  ];
}

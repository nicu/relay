// Timers (docs/plans/playbooks.md › Timers): an agent starts and stops its
// own timer, from a chat or a hook. One entry per issue per day; starting
// again resumes it. Kept in Relay only and never sent to Jira (time reaches
// Jira when the user accepts its timesheet draft), so starting and stopping
// are `local`: every client that reads may, and they run at once (an MCP
// write is never on the undo stack).

import { z } from 'zod';
import {
  clockLabel,
  entrySeconds,
  isRunning,
  type TimerEntry,
} from '../../../shared/timers';
import type { McpToolDef } from '../types';
import { issueKey, ok, tool, type McpToolDeps } from './shared';

const upper = (key: string) => key.trim().toUpperCase();

/** An entry as a tool shows it: ISO times, the time it holds so far. */
const shown = (entry: TimerEntry, now: number) => ({
  id: entry.id,
  issueKey: entry.issueKey,
  day: entry.day,
  startedAt: new Date(entry.startedAt).toISOString(),
  running: isRunning(entry),
  elapsed: clockLabel(entrySeconds(entry, now)),
  seconds: entrySeconds(entry, now),
  source: entry.source,
  ...(entry.startedFrom ? { startedFrom: entry.startedFrom } : {}),
});

export function timerTools(deps: McpToolDeps): McpToolDef[] {
  const now = deps.now ?? Date.now;
  const today = () => deps.stores.get('timers').entries;
  const running = () => today().filter(isRunning);

  return [
    tool({
      name: 'list_timers',
      effect: 'read',
      description:
        "The user's timers today: one per issue, when it was first started, the time it holds and whether it runs now. Several may run at once (parallel work). Kept in Relay only; time reaches Jira when the user accepts its timesheet draft.",
      input: {},
      run: () => {
        const at = now();
        return ok({
          timers: today().map((entry) => ({
            ...shown(entry, at),
            summary: entry.summary,
          })),
        });
      },
    }),
    tool({
      name: 'start_timer',
      calls: ['timers.switch', 'timers.start'],
      description:
        'Starts the timer on an issue for the work you are doing on it now; if it ran earlier today, it resumes. An issue already running keeps running. Other timers keep running unless `switch` is true. Kept in Relay only, never sent to Jira: the user reviews the time on their Timesheet. Only issues are timed; for work with no issue, create a draft issue first (create_issue_draft).',
      input: {
        key: issueKey.describe('The issue (PAY-123 or D-1).'),
        switch: z
          .boolean()
          .optional()
          .describe('Stop every other running timer (default false).'),
      },
      run: async ({ key: given, switch: stopOthers }) => {
        const key = upper(given);
        // The app's own commands, from no window: the agent's source.
        const params = { key, source: 'agent' as const, from: 'mcp' as const };
        const started = stopOthers
          ? await deps.commands.run('timers.switch', params, null)
          : await deps.commands.run('timers.start', params, null);
        const entry = running().find((one) => one.issueKey === key);
        const timer = entry ? shown(entry, now()) : { issueKey: key };
        if (started && 'started' in started && !started.started)
          return ok({ status: 'already running', timer });
        return ok({
          status: 'running',
          timer,
          note: 'Kept in Relay, not in Jira: the user accepts the time on their Timesheet.',
        });
      },
    }),
    tool({
      name: 'stop_timer',
      calls: ['timers.stopAll', 'timers.stop'],
      description:
        'Stops running timers: the one on `key`, or every running timer when `all` is true. The time they ran stays on the issue for today. Kept in Relay only, never sent to Jira.',
      input: {
        key: issueKey
          .optional()
          .describe('The issue whose timer stops (PAY-123).'),
        all: z.boolean().optional().describe('Stop every running timer.'),
      },
      run: async ({ key: given, all }) => {
        if (!given && !all) {
          throw new Error('Give the issue whose timer stops, or all: true.');
        }
        const key = given ? upper(given) : null;
        const stopping = running().filter(
          (entry) => all || entry.issueKey === key,
        );
        if (!stopping.length) {
          return ok({
            status: 'nothing running',
            ...(key ? { issueKey: key } : {}),
          });
        }
        await (all
          ? deps.commands.run('timers.stopAll', undefined, null)
          : deps.commands.run('timers.stop', { key: key ?? undefined }, null));
        const at = now();
        return ok({
          status: 'stopped',
          stopped: stopping.map((entry) =>
            shown(
              {
                ...entry,
                seconds: entrySeconds(entry, at),
                runningSince: null,
              },
              at,
            ),
          ),
        });
      },
    }),
  ];
}

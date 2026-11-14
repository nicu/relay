// A project's bugs as Jira and git record them (shared/bug-evidence.ts):
// where bug fixes land, bugs per component, and issues that bounced back.
// Counts with their evidence; nothing read from wording. Read-only.

import { z } from 'zod';
import { BUG_RANGES } from '../../../shared/bug-evidence';
import type { McpToolDef } from '../types';
import { compact } from './knowledge';
import { ok, read, tool, type McpToolDeps } from './shared';

const input = {
  project: z
    .string()
    .min(1)
    .describe('Project key, e.g. NW.'),
  range: z
    .enum(BUG_RANGES as [string, ...string[]])
    .optional()
    .describe(
      'How far back: `30d`, `90d` (the default), or `release`: since the project’s last released version.',
    ),
};

type Range = 'release' | '30d' | '90d';

export function bugTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'bug_hotspots',
      mode: 'read',
      description:
        "Where a project's bug fixes land: the files changed by commits whose message names a Bug of the project (from the linked repositories' git history), most bugs first, each with its bugs and commits (a file only one bug's fixes changed is left out); and bugs created per component, with how many of them were reopened. Over the last 30 or 90 days, or since the last release.",
      input,
      run: async ({ project, range }) => {
        const { data } = await read(deps, 'bugHotspots', {
          projectKey: project.toUpperCase(),
          ...(range && { range: range as Range }),
        });
        return ok(compact(data));
      },
    }),
    tool({
      name: 'bounce_backs',
      mode: 'read',
      description:
        "A project's issues that bounced back, from Jira's stored changelog: reopened (moved from a done status back to one not done), or moved between the same two statuses 3 or more times, either way. The latest first, each with its counts and a one-line reason. Over the last 30 or 90 days, or since the last release.",
      input,
      run: async ({ project, range }) => {
        const { data } = await read(deps, 'bounceBacks', {
          projectKey: project.toUpperCase(),
          ...(range && { range: range as Range }),
        });
        return ok(compact(data));
      },
    }),
  ];
}

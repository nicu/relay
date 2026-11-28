// Triage's evidence for outside LLM apps (docs/plans/triage-suggestions.md):
// the same suggestions Triage shows, each with the records that make it,
// so a client can do the judgement with the same evidence. Read only:
// accepting stays the
// user's, or a write tool's (set_fields, assign_issue, link_issues).

import { z } from 'zod';
import { runQuery } from '../../data/queries';
import type { McpToolDef } from '../types';
import { ACTIVITY_QUERIES } from '../../../shared/features/activity/operations';
import { fieldsOf, notStored, ok, tool, type McpToolDeps } from './shared';

export function triageTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'get_triage_suggestions',
      effect: 'read',
      description:
        'What the stored record suggests for picking up each issue, as Triage shows it: its epic (from issues it links or names, issues sharing its code, and where the reporter’s similar issues went), its assignee (who has its linked issues, who committed to the files its related issues changed, who resolved the reporter’s similar issues) and issues with the same words in their summary (a search, never a verdict of duplicate). Each suggestion has `kind`, `value` (the epic’s key, the person’s account id, the other issue’s key), `label` and `evidence` (sentences, each with the `keys`, `files` and `people` it rests on). Weak evidence suggests nothing; dismissed suggestions are left out. Works offline, over stored issues.',
      input: fieldsOf(ACTIVITY_QUERIES.triageSuggestions, {
        keys: z
          .array(z.string().min(1))
          .min(1)
          .max(100)
          .describe('Issue keys, e.g. ["NW-231"].'),
      }),
      run: async ({ keys }) => {
        const upper = keys.map((key) => key.trim().toUpperCase());
        const { data } = await runQuery(deps.queries, 'triageSuggestions', {
          keys: upper,
        });
        return ok({
          suggestions: upper.map((key) => ({
            key,
            ...(key in data
              ? { suggestions: data[key] }
              : { error: notStored(key) }),
          })),
        });
      },
    }),
  ];
}

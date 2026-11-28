// The Search page's search (docs/plans/shell-redesign.md › 5) as one tool:
// every kind it finds at once, from what's stored, so it works offline.
// Each kind is the query the page reads: searchIssues, searchComments and
// searchDecisions.

import { z } from 'zod';
import { excerptMarkdown } from '../../../shared/excerpt';
import { searchOperatorsText } from '../../../shared/issue-search';
import { SEARCH_KINDS, type SearchKind } from '../../../shared/search-page';
import type { McpToolDef } from '../types';
import { ok, read, tool, type McpToolDeps } from './shared';

/** Results of each kind, unless asked, and at most. */
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

const iso = (at: number) => new Date(at).toISOString();

export function searchTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'search_all',
      effect: 'read',
      description: `Searches everything Relay stores, as its Search page does, every kind at once: issues (full-text over key, summary, description and comments, with operators, as search_issues), comments and descriptions (the line holding the most of the words, under its issue) and decision records. Matched words are in **bold**. Works offline; finds only what is stored: for Jira's own text search, the Search page's Search Jira, or search_jira with \`text ~\` when Jira searches are allowed. Operators:\n${searchOperatorsText()}`,
      input: {
        text: z
          .string()
          .min(1)
          .max(500)
          .describe(
            'Words and operators: `sync diagram project:NW is:open`. Operators narrow issues and comments.',
          ),
        kinds: z
          .array(z.enum(SEARCH_KINDS as [SearchKind, ...SearchKind[]]))
          .optional()
          .describe(
            'Only these kinds (issues, comments, decisions); default all.',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_LIMIT)
          .optional()
          .describe(
            `At most this many of each kind (default ${DEFAULT_LIMIT}).`,
          ),
      },
      run: async ({ text, kinds, limit = DEFAULT_LIMIT }) => {
        const wanted = new Set<SearchKind>(kinds ?? SEARCH_KINDS);
        const out: Record<string, unknown> = {};
        if (wanted.has('issues')) {
          out.issues = read(deps, 'searchIssues', {
            text,
            limit,
          }).data.items.map(({ match, ...issue }) =>
            match
              ? {
                  ...issue,
                  match: {
                    field: match.field,
                    excerpt: excerptMarkdown(match.excerpt),
                  },
                }
              : issue,
          );
        }
        if (wanted.has('comments')) {
          out.comments = read(deps, 'searchComments', {
            text,
            limit,
          }).data.items.map((hit) => ({
            issue: { key: hit.issue.key, summary: hit.issue.summary },
            place: hit.place,
            ...(hit.commentId ? { commentId: hit.commentId } : {}),
            ...(hit.author ? { author: hit.author.name } : {}),
            line: excerptMarkdown(hit.line),
            at: iso(hit.at),
          }));
        }
        if (wanted.has('decisions')) {
          const { data } = read(deps, 'searchDecisions', { text, limit });
          out.decisions = data.map(({ decision, line }) => ({
            id: decision.id,
            epicKey: decision.epicKey,
            line: excerptMarkdown(line),
            decidedAt: iso(decision.decidedAt),
            ...(decision.decidedBy
              ? { decidedBy: decision.decidedBy.name }
              : {}),
          }));
        }
        return ok(out);
      },
    }),
  ];
}

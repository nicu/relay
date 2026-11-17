// The Search page's search (docs/plans/shell-redesign.md › 5) as one tool:
// every kind it finds at once, from what's stored, so it works offline.
// Each kind is the query the page reads: searchIssues, searchComments,
// knowledgeSearch (commits and code) and searchDocs.

import { z } from 'zod';
import { excerptMarkdown } from '../../../shared/excerpt';
import {
  searchFreeText,
  searchOperatorsText,
} from '../../../shared/issue-search';
import {
  CODE_HIT_KINDS,
  SEARCH_KINDS,
  relatedNotFound,
  type SearchKind,
} from '../../../shared/search-page';
import type { McpToolDef } from '../types';
import { compact } from './knowledge';
import { ok, read, tool, type McpToolDeps } from './shared';

/** Results of each kind, unless asked, and at most. */
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

const iso = (at: number) => new Date(at).toISOString();

export function searchTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'search',
      mode: 'read',
      description: `Searches everything Relay stores, as its Search page does, every kind at once: issues (full-text over key, summary, description and comments, with operators, as search_issues), issues related by meaning that share none of the words (with the search model; “chat” finds a CXone or Chatti issue), comments and descriptions (the line holding the most of the words, under its issue), commits and code comments (product knowledge, as knowledge_search; the plain words only) and docs and decision records (each doc once, at its best section). Matched words are in **bold**. Works offline; finds only what is stored: for Jira's own text search, the Search page's Search Jira, or jql_search with \`text ~\`. Operators:\n${searchOperatorsText()}`,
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
            'Only these kinds (issues, related, comments, code, docs); default all.',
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
        const words = searchFreeText(text);
        const out: Record<string, unknown> = {};
        if (wanted.has('issues')) {
          out.issues = read(deps, 'searchIssues', { text, limit }).data.map(
            ({ match, ...issue }) =>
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
        if (wanted.has('related') && words) {
          const { data } = await read(deps, 'searchRelated', {
            text: words,
            limit,
          });
          const byWords = new Set(
            ((out.issues ?? []) as { key: string }[]).map((one) => one.key),
          );
          out.related = data.meaning
            ? relatedNotFound(data.issues, byWords).map(
                ({ issue, similarity }) => ({
                  key: issue.key,
                  summary: issue.summary,
                  status: issue.status.name,
                  similarity: Math.round(similarity * 100) / 100,
                }),
              )
            : 'Needs the search model (Settings › Model › Download Search Model).';
        }
        if (wanted.has('comments')) {
          out.comments = read(deps, 'searchComments', { text, limit }).data.map(
            (hit) => ({
              issue: { key: hit.issue.key, summary: hit.issue.summary },
              place: hit.place,
              ...(hit.commentId ? { commentId: hit.commentId } : {}),
              ...(hit.author ? { author: hit.author.name } : {}),
              line: excerptMarkdown(hit.line),
              at: iso(hit.at),
            }),
          );
        }
        if (wanted.has('code')) {
          const { data } = words
            ? await read(deps, 'knowledgeSearch', {
                text: words,
                kinds: CODE_HIT_KINDS,
              })
            : { data: { hits: [], files: [] } };
          out.code = compact({
            hits: data.hits.slice(0, limit),
            files: data.files.slice(0, limit),
          });
        }
        if (wanted.has('docs')) {
          const { data } = read(deps, 'searchDocs', { text, limit });
          out.docs = data.docs.map((doc) => ({
            docId: doc.docId,
            title: doc.title,
            ...(doc.section ? { section: doc.section } : {}),
            line: excerptMarkdown(doc.line),
            fetchedAt: iso(doc.at),
          }));
          out.decisions = data.decisions.map(({ decision, line }) => ({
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

// Doc sources (docs/plans/doc-sources.md): the docs an issue sees (its own,
// its epic's, its project's), search over their snapshots, and a snapshot
// read whole or by section. Read-only and local: they answer offline from
// what was fetched; `docs.refresh` fetches again.

import { z } from 'zod';
import { allDocs, normalizeDocUrl } from '../../../shared/docs/model';
import type { McpToolDef } from '../types';
import { compact } from './knowledge';
import { notStored, ok, read, tool, type McpToolDeps } from './shared';

/** Most passages `docs_search` returns. */
const MAX_K = 25;

/** The docs a scope names: an issue key (all it sees) or `project:KEY` (the project's own). */
function scopeDocIds(deps: McpToolDeps, scope: string): string[] {
  const project = /^project:(.+)$/i.exec(scope.trim())?.[1]?.toUpperCase();
  if (project) {
    const { data } = read(deps, 'docSources', { project });
    return data.projectDocs.map((one) => one.url);
  }
  const key = scope.trim().toUpperCase();
  const { data } = read(deps, 'issueDocs', { key });
  if (!data) throw new Error(notStored(key));
  return allDocs(data).map((one) => one.url);
}

export function docTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'docs_for',
      mode: 'read',
      description:
        "The documentation an issue sees: docs attached to it, to its epic and to its project, nearest first, each with its scope, docId and whether a snapshot was fetched (and when). Read one with docs_read; search them with docs_search. `found`: links in the issue's text that aren't docs yet.",
      input: {
        issueKey: z.string().min(1).describe('Issue key, e.g. PAY-12.'),
      },
      run: ({ issueKey }) => {
        const key = issueKey.trim().toUpperCase();
        const { data } = read(deps, 'issueDocs', { key });
        if (!data) throw new Error(notStored(key));
        const row = (doc: (typeof data.attached)[number]) => ({
          docId: doc.url,
          title: doc.snapshot?.title ?? doc.title,
          scope: `${doc.scope.kind}:${doc.scope.key}`,
          origin: doc.origin,
          fetchedAt: doc.snapshot?.fetchedAt
            ? new Date(doc.snapshot.fetchedAt).toISOString()
            : null,
          status: doc.snapshot?.status ?? 'not fetched',
          error: doc.snapshot?.error ?? null,
        });
        return ok(
          compact({
            key,
            attached: data.attached.map(row),
            inherited: data.inherited.map(row),
            found: data.found.map((one) => one.url),
          }),
        );
      },
    }),
    tool({
      name: 'docs_search',
      mode: 'read',
      description:
        'Searches fetched doc snapshots for words, best match first: each passage verbatim with its heading path, docId, section (for docs_read) and the date that version was fetched. Works offline. `scope`: an issue key (the docs it sees) or `project:KEY`; all docs when left out.',
      input: {
        query: z.string().min(1).max(500).describe('Words to find.'),
        scope: z
          .string()
          .optional()
          .describe('An issue key (PAY-12) or project:PAY.'),
        k: z
          .number()
          .int()
          .min(1)
          .max(MAX_K)
          .optional()
          .describe('How many passages, 10 by default.'),
      },
      run: async ({ query, scope, k }) => {
        const docIds = scope ? scopeDocIds(deps, scope) : undefined;
        if (docIds && docIds.length === 0) return ok({ hits: [] });
        const { data } = await read(deps, 'knowledgeDocSearch', {
          text: query,
          ...(docIds && { docIds }),
          k: k ?? 10,
        });
        return ok({
          hits: data.map((hit) => ({
            docId: hit.docId,
            title: hit.title,
            headingPath: hit.headingPath.join(' › '),
            section: hit.section,
            quote: hit.quote,
            fetchedAt: new Date(hit.fetchedAt).toISOString(),
          })),
        });
      },
    }),
    tool({
      name: 'docs_read',
      mode: 'read',
      description:
        "A doc's latest snapshot as Markdown, with its outline; only one section when `section` names a heading (its text or anchor, as docs_search gives it).",
      input: {
        docId: z
          .string()
          .min(1)
          .describe(
            'The doc, as docs_for or docs_search give it (its address).',
          ),
        section: z.string().optional().describe('A heading, e.g. "Rollout".'),
      },
      run: ({ docId, section }) => {
        const id = normalizeDocUrl(docId) ?? docId;
        const { data } = read(deps, 'docRead', {
          docId: id,
          ...(section && { section }),
        });
        if (!data)
          throw new Error(
            `${id} hasn’t been fetched yet. Relay fetches a doc when it’s added, or on Refresh Docs.`,
          );
        return ok({
          docId: data.docId,
          title: data.title,
          fetchedAt: new Date(data.fetchedAt).toISOString(),
          versions: data.versions,
          outline: data.outline.map(
            (one) => `${'#'.repeat(one.level)} ${one.text}`,
          ),
          ...(data.section && { section: data.section.text }),
          text: data.text,
        });
      },
    }),
  ];
}

// Product knowledge (docs/plans/product-knowledge.md): what Jira and git
// prove about how issues, commits, files and releases connect, each link
// with its evidence, and search over issues, comments, commits and docs.
// Read-only: they report sources; interpreting them is the caller's.

import { z } from 'zod';
import type { McpToolDef } from '../types';
import { ok, read, tool, type McpToolDeps } from './shared';

/** A result, compact: empty lists and absent values left out, highlight offsets dropped. */
export function compact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compact);
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    if (key === 'highlight' || field === null || field === undefined) continue;
    if (Array.isArray(field) && field.length === 0) continue;
    out[key] = compact(field);
  }
  return out;
}

export function knowledgeTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'knowledge_issue_code',
      mode: 'read',
      description:
        "An issue's code, from the linked repositories' git history: the commits whose message names its key (with the first release holding each, and whether it's merged), the files they changed (and whether each is still there), the releases that shipped it, and issues related by evidence (one names the other, or their commits changed the same files). Every link comes from git or Jira, nothing inferred.",
      input: { key: z.string().min(1).describe('Issue key, e.g. PAY-12.') },
      run: async ({ key }) => {
        const { data, syncedAt } = await read(deps, 'knowledgeIssueCode', {
          key,
        });
        if (!data)
          throw new Error(
            `${key} isn't in product knowledge yet: it reads the followed projects. Sync, or check the key.`,
          );
        return ok({ ...(compact(data) as object), syncedAt });
      },
    }),
    tool({
      name: 'knowledge_code_issues',
      mode: 'read',
      description:
        'What changed a file or folder: its commits, newest first, and the issues they name, most commits first. A folder is a path ending in `/`.',
      input: {
        path: z
          .string()
          .min(1)
          .describe(
            'A path in the repository: `src/checkout/redirect.ts`, or `src/checkout/` for a folder.',
          ),
        repo: z
          .string()
          .optional()
          .describe('The linked repository, by name; all when left out.'),
      },
      run: async ({ path, repo }) => {
        const { data } = await read(deps, 'knowledgeCodeIssues', {
          path,
          ...(repo && { repo }),
        });
        return ok(compact(data));
      },
    }),
    tool({
      name: 'knowledge_topics',
      mode: 'read',
      description:
        "The product's topics as Jira groups them: epics, components and labels, each with how many issues and commits name it; those with most linked code first.",
      input: {
        filter: z.string().optional().describe('Matches topic names.'),
      },
      run: async ({ filter }) => {
        const { data } = await read(deps, 'knowledgeTopics', {
          ...(filter && { filter }),
        });
        return ok({ topics: compact(data) });
      },
    }),
    tool({
      name: 'knowledge_topic',
      mode: 'read',
      description:
        'One topic whole: its issues, the files their commits changed, the releases that shipped them, and its timeline (status moves, reopenings, fix-version moves, commits, releases), newest first.',
      input: {
        id: z
          .string()
          .min(1)
          .describe(
            'A topic id as knowledge_topics lists it: `epic:PAY-1`, `component:PAY/Checkout`, `label:payments`.',
          ),
      },
      run: async ({ id }) => {
        const { data } = await read(deps, 'knowledgeTopic', { id });
        if (!data)
          throw new Error(`No topic ${id}. knowledge_topics lists them.`);
        return ok(compact(data));
      },
    }),
    tool({
      name: 'knowledge_search',
      mode: 'read',
      description:
        'Searches issues, comments, commit messages and repository docs for words, best match first, each quoted verbatim with its source (issue, comment, commit or doc) and issue; and files whose path holds the text. When Relay’s search model is downloaded it also finds passages close in meaning that share no word with the text (each hit’s `match` says words, meaning or both), all on this computer. It finds; it doesn’t answer.',
      input: {
        text: z.string().min(1).max(500).describe('Words to find.'),
        kinds: z
          .array(
            z.enum([
              'summary',
              'spec',
              'comment',
              'commit',
              'doc',
              'code-comment',
            ]),
          )
          .optional()
          .describe('Only passages of these kinds.'),
        mode: z
          .enum(['auto', 'words'])
          .optional()
          .describe(
            '`words`: exact word matches only. `auto` (default): words, and meaning when the search model is downloaded.',
          ),
      },
      run: async ({ text, kinds, mode }) => {
        const { data } = await read(deps, 'knowledgeSearch', {
          text,
          ...(kinds ? { kinds } : {}),
          ...(mode ? { mode } : {}),
        });
        return ok(compact(data));
      },
    }),
    tool({
      name: 'knowledge_issue_evidence',
      mode: 'read',
      description:
        "Evidence from an issue's code, each fact with the evidence that makes it (`evidence.text`, and the keys, commits and files it rests on). `regressions`: for a bug, the closed issues it may be a regression of: same component, their commits changed the same files as the bug's, and they shipped (release or tag date, else resolved) at most 30 days before the bug was created; none on weaker evidence, and none the user marked Not related. `sameFiles`: the issues in progress or closed whose commits changed the files this issue's commits change, in progress first, then closed, each newest first (who else works there, what to retest). `tests`: how many of its commits' files are tests (`*.test.*`, `*.spec.*`, `__tests__/`, `e2e/`, `test/`). Nothing is inferred from wording.",
      input: { key: z.string().min(1).describe('Issue key, e.g. PAY-12.') },
      run: async ({ key }) => {
        const upper = key.trim().toUpperCase();
        const { data, syncedAt } = await read(deps, 'knowledgeIssueEvidence', {
          key: upper,
        });
        if (!data)
          throw new Error(
            `${upper} isn't in product knowledge yet: it reads the followed projects. Sync, or check the key.`,
          );
        return ok({ ...(compact(data) as object), syncedAt });
      },
    }),
  ];
}

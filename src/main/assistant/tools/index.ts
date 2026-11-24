// The Assistant's code tools over one linked repository or several: git,
// file reads, search (ripgrep) and structure (tree-sitter outlines for
// TypeScript, TSX and C#). With several, every path starts with its
// repository's name (`northwind/src/…`) and each stays confined on its own.
// Every result is trimmed for a small model's context. Read-only.

import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import {
  commitRev,
  ignoredExcludes,
  literal,
  readText,
  realRepo,
  refusal,
  relPath,
  resolveInRepo,
  SECRET_PATHSPECS,
} from './confine';
import { findIssueCodeIn } from './issue';
import { outline } from './outline';
import { firstLines, git, NO_DRIVERS, trim } from './run';
import type { CodeRepo } from './resolve';
import { searchHits, searchText } from './search';
import { errorMessage } from '../../../shared/errors';

/** What the repository holds for an issue's key: its branch and changes. */
export interface IssueCode {
  /** The branch whose name holds the key, if any. */
  branch?: string;
  /** The branch it was cut from (main, master, develop). */
  base?: string;
  /** Commits mentioning the key, newest first: `abc1234 Subject`. */
  commits: string[];
  /** Files changed on the branch (or by those commits), repo-relative. */
  files: string[];
  /** The combined diff, trimmed. */
  diff: string;
}

/** Finds the issue's branch and changes in `repo`; null when nothing mentions the key. */
export async function findIssueCode(
  repo: string,
  issueKey: string,
): Promise<IssueCode | null> {
  try {
    return await findIssueCodeIn(await realRepo(repo), issueKey.trim());
  } catch {
    return null;
  }
}

const MAX_OUTPUT = 30_000;
const MAX_LIST = 300;
const MAX_READ_LINES = 300;
const MAX_LINE = 400;
const MAX_LOG = 50;
const MAX_SEARCH = 80;

/** Runs a tool body; a refusal or failure comes back as text for the model. */
async function answer(body: () => Promise<string>): Promise<string> {
  try {
    return trim(await body(), MAX_OUTPUT);
  } catch (error) {
    return errorMessage(error);
  }
}

/** One repository the tools reach: its folder and the prefix of its paths. */
interface Place {
  folder: string;
  /** `northwind/`, or '' for v1's single unprefixed repository. */
  prefix: string;
}

/** Where a path the model gave points to. */
interface Located extends Place {
  /** The path inside that repository; `.` for its root. */
  rest: string;
}

/**
 * How the model's paths map to repositories: one folder as is (v1), or
 * several by their names.
 */
interface Scope {
  places: Place[];
  /** A sentence for tool descriptions. */
  hint: string;
  pathExample: string;
  /** `p` as a repository and the path in it; the root of none for multi `.`. */
  locate(p: string): Located | null;
}

const isRoot = (p: string) => /^(\.?\/?)?$/.test(p.trim());

function singleScope(folder: string): Scope {
  return {
    places: [{ folder, prefix: '' }],
    hint: '',
    pathExample: 'src/app.ts',
    locate: (p) => ({ folder, prefix: '', rest: p || '.' }),
  };
}

function multiScope(repos: CodeRepo[]): Scope {
  const places = repos.map((repo) => ({
    folder: repo.path,
    prefix: `${repo.name}/`,
    name: repo.name,
  }));
  const names = places.map((place) => place.prefix).join(', ');
  return {
    places,
    hint: ` Paths start with the repository's name (${names}).`,
    pathExample: `${repos[0]?.name ?? 'repo'}/src/app.ts`,
    locate(p) {
      if (isRoot(p)) return null;
      const clean = p.trim().replace(/^\.\//, '');
      const cut = clean.indexOf('/');
      const head = cut < 0 ? clean : clean.slice(0, cut);
      const place = places.find(
        (one) => one.name.toLowerCase() === head.toLowerCase(),
      );
      if (!place)
        throw new Error(
          `${p} doesn’t start with a repository name: one of ${names}.`,
        );
      const rest = cut < 0 ? '.' : clean.slice(cut + 1) || '.';
      return { folder: place.folder, prefix: place.prefix, rest };
    },
  };
}

/** Lines from several repositories, each under its name; one repository's as is. */
function labelled(parts: { place: Place; text: string }[]): string {
  if (parts.length === 0) return 'No repository to read.';
  if (parts.length === 1 && !parts[0].place.prefix) return parts[0].text;
  return parts
    .map(({ place, text }) => `# ${place.prefix}\n${text}`)
    .join('\n\n');
}

/**
 * The tools an agent may call: list_files, read_file, search, outline,
 * git_log, git_show, git_diff. `repos` is one folder (paths as in it, v1)
 * or several repositories (paths prefixed with their names, `name/src/…`;
 * an unknown prefix is refused, and each repository stays confined on its
 * own). `onRead` hears each file read, for the draft's basis, as the model
 * named it.
 */
export function createCodeTools(
  repos: string | CodeRepo[],
  onRead: (file: string) => void,
): ToolSet {
  const scope =
    typeof repos === 'string' ? singleScope(repos) : multiScope(repos);
  const { places, hint } = scope;
  const pathField = z.string().describe(`Path, e.g. ${scope.pathExample}`);
  /** `p` in one repository; refuses the multi root, where no file is. */
  const at = (p: string): Located => {
    const found = scope.locate(p);
    if (!found)
      throw new Error(
        `Name a repository first: ${places.map((place) => place.prefix).join(', ')}.`,
      );
    return found;
  };

  /** Runs `body` in the repository `path` names, or in every one when it names none. */
  const each = async (
    path: string | undefined,
    body: (place: Place, rest: string | undefined) => Promise<string>,
  ) => {
    const found = path === undefined ? null : scope.locate(path);
    if (found) {
      const text = await body(found, found.rest);
      return labelled([{ place: found, text }]);
    }
    const parts = [];
    for (const place of places)
      parts.push({ place, text: await body(place, undefined) });
    return labelled(parts);
  };

  const listIn = async (
    place: Place,
    dir: string,
    glob: string | undefined,
    signal: AbortSignal | undefined,
  ): Promise<string[] | string> => {
    const { root, rel } = await resolveInRepo(place.folder, dir);
    const prefix = rel === '.' ? '' : `${rel}/`;
    const spec = glob
      ? `:(glob)${prefix}${glob.includes('/') ? '' : '**/'}${glob}`
      : rel;
    const result = await git(
      root,
      ['ls-files', '--cached', '--others', '--exclude-standard', '--', spec],
      signal,
    );
    if (!result.ok) return `list_files failed: ${result.stderr.trim()}`;
    return [...new Set(result.stdout.split('\n'))]
      .filter((file) => file && refusal(file) == null)
      .map((file) => `${place.prefix}${file}`);
  };

  return {
    list_files: tool({
      description: `List files git knows in a folder (tracked or new, not ignored). Optional glob such as *.ts or **/*.cs.${hint}`,
      inputSchema: z.object({
        dir: z
          .string()
          .describe(
            typeof repos !== 'string'
              ? 'Folder, e.g. a repository name; "." for every repository'
              : 'Repo-relative folder; "." for the root',
          ),
        glob: z.string().optional(),
      }),
      execute: ({ dir, glob }, { abortSignal }) =>
        answer(async () => {
          const found = scope.locate(dir);
          const targets = found
            ? [{ place: found, rest: found.rest }]
            : places.map((place) => ({ place, rest: '.' }));
          const files: string[] = [];
          const failures: string[] = [];
          for (const { place, rest } of targets) {
            const listed = await listIn(place, rest, glob, abortSignal);
            if (typeof listed === 'string') {
              // One repository failing doesn't hide what the others list.
              failures.push(
                targets.length > 1 ? `${place.prefix}: ${listed}` : listed,
              );
            } else files.push(...listed);
          }
          if (files.length === 0)
            return failures.length
              ? failures.join('\n')
              : `No files in ${dir}${glob ? ` matching ${glob}` : ''}.`;
          return firstLines(
            [...failures, ...files].join('\n'),
            MAX_LIST,
            'narrow dir or glob',
          );
        }),
    }),

    read_file: tool({
      description: `Read a text file with line numbers, at most ${MAX_READ_LINES} lines per call. Use startLine and endLine (1-based, inclusive) for more.${hint}`,
      inputSchema: z.object({
        path: pathField,
        startLine: z.number().int().min(1).optional(),
        endLine: z.number().int().min(1).optional(),
      }),
      execute: ({ path, startLine, endLine }) =>
        answer(async () => {
          const place = at(path);
          const file = await resolveInRepo(place.folder, place.rest);
          const name = `${place.prefix}${file.rel}`;
          const lines = (await readText(file)).split('\n');
          if (lines.at(-1) === '') lines.pop();
          if (lines.length === 0) return `${name} is empty.`;
          const from = startLine ?? 1;
          if (from > lines.length)
            return `${name} has ${lines.length} lines; startLine ${from} is past the end.`;
          if (endLine != null && endLine < from)
            return `endLine ${endLine} is before startLine ${from}.`;
          const to = Math.min(
            endLine ?? lines.length,
            from + MAX_READ_LINES - 1,
            lines.length,
          );
          onRead(name);
          const width = String(to).length;
          const body = lines
            .slice(from - 1, to)
            .map((line, i) => {
              const text =
                line.length > MAX_LINE ? `${line.slice(0, MAX_LINE)}…` : line;
              return `${String(from + i).padStart(width)}  ${text}`;
            })
            .join('\n');
          const more =
            to < lines.length ? `; continue with startLine ${to + 1}` : '';
          return `${name} (lines ${from}-${to} of ${lines.length}${more})\n${body}`;
        }),
    }),

    search: tool({
      description: `Search file contents with a regex (ripgrep, smart case). Returns file:line:text. Optional glob such as *.ts or src/**.${
        hint
          ? `${hint} A glob starting with one searches only that repository.`
          : ''
      }`,
      inputSchema: z.object({
        pattern: z.string().min(1),
        glob: z.string().optional(),
      }),
      execute: ({ pattern, glob }, { abortSignal }) =>
        answer(async () => {
          if (glob?.split('/').includes('..'))
            return `${glob} is outside the repository.`;
          if (places.length === 0) return 'No repository to search.';
          if (typeof repos === 'string')
            return searchText(
              await searchHits(
                await realRepo(places[0].folder),
                pattern,
                glob,
                abortSignal,
              ),
            );
          // Several repositories: the one a glob names, or all of them,
          // sharing one budget of lines.
          let targets = places.map((place) => ({ place, glob }));
          if (glob && glob.includes('/')) {
            const head = `${glob.split('/')[0]}/`.toLowerCase();
            const named = places.find(
              (place) => place.prefix.toLowerCase() === head,
            );
            if (named) {
              const rest = glob.slice(glob.indexOf('/') + 1);
              targets = [
                {
                  place: named,
                  glob: rest && rest !== '**' ? rest : undefined,
                },
              ];
            }
          }
          const shown: string[] = [];
          let more = 0;
          const failures: string[] = [];
          for (const target of targets) {
            const hits = await searchHits(
              await realRepo(target.place.folder),
              pattern,
              target.glob,
              abortSignal,
              Math.max(MAX_SEARCH - shown.length, 0),
            );
            if ('message' in hits) {
              if (hits.message.startsWith('Search failed'))
                failures.push(`${target.place.prefix}: ${hits.message}`);
              continue;
            }
            shown.push(
              ...hits.shown.map((line) => `${target.place.prefix}${line}`),
            );
            more += hits.more;
          }
          if (shown.length === 0)
            return failures.length
              ? failures.join('\n')
              : `No matches for ${pattern}${glob ? ` in ${glob}` : ''}.`;
          return searchText({ shown, more });
        }),
    }),

    outline: tool({
      description: `The structure of a TypeScript, TSX, JavaScript or C# file: classes, interfaces, functions and methods with signatures and line ranges. Cheaper than read_file.${hint}`,
      inputSchema: z.object({ path: pathField }),
      execute: ({ path }) =>
        answer(async () => {
          const place = at(path);
          const file = await resolveInRepo(place.folder, place.rest);
          const name = `${place.prefix}${file.rel}`;
          const text = await outline(name, await readText(file));
          onRead(name);
          return text;
        }),
    }),

    git_log: tool({
      description: `Recent commits, newest first, optionally only those touching a path. n defaults to 20, at most ${MAX_LOG}.${
        hint ? `${hint} Without a path, each repository's.` : ''
      }`,
      inputSchema: z.object({
        path: pathField.optional(),
        n: z.number().int().min(1).optional(),
      }),
      execute: ({ path, n }, { abortSignal }) =>
        answer(() =>
          each(path, async (place, rest) => {
            // A path as every other code tool takes it: through symlinks,
            // inside the repository, never a secret or an ignored file.
            const { root, rel } = rest
              ? await resolveInRepo(place.folder, rest)
              : { root: await realRepo(place.folder), rel: '' };
            const paths = rel ? ['--', literal(rel)] : [];
            const result = await git(
              root,
              [
                'log',
                `-n${Math.min(n ?? 20, MAX_LOG)}`,
                '--date=short',
                '--format=%h %ad %an  %s',
                ...paths,
              ],
              abortSignal,
            );
            if (!result.ok) return `git_log failed: ${result.stderr.trim()}`;
            return result.stdout.trim() || 'No commits.';
          }),
        ),
    }),

    git_show: tool({
      description: `A commit: its message, files changed and diff, optionally only for one path.${
        hint
          ? `${hint} Without a path, every repository that has the commit.`
          : ''
      }`,
      inputSchema: z.object({
        rev: z.string().describe('Commit hash, branch or tag'),
        path: pathField.optional(),
      }),
      execute: ({ rev, path }, { abortSignal }) =>
        answer(() =>
          eachFound(
            path,
            `${rev} is in none of the repositories.`,
            async (place, rest) => {
              const root = await realRepo(place.folder);
              const target = commitRev(rev);
              const paths = [
                ...(rest ? [literal(relPath(root, rest))] : []),
                ...SECRET_PATHSPECS,
              ];
              const ignored = await ignoredExcludes(
                root,
                [
                  'show',
                  '-m',
                  '--name-only',
                  '-z',
                  '--no-renames',
                  '--format=',
                  '--end-of-options',
                  target,
                  '--',
                  ...paths,
                ],
                abortSignal,
              );
              if (!ignored.ok)
                return { ok: false, text: `git_show failed: ${ignored.error}` };
              const result = await git(
                root,
                [
                  'show',
                  ...NO_DRIVERS,
                  '--stat',
                  '--patch',
                  '--format=commit %H%nAuthor: %an%nDate: %ad%n%n%B',
                  '--date=short',
                  '--end-of-options',
                  target,
                  '--',
                  ...paths,
                  ...ignored.excludes,
                ],
                abortSignal,
              );
              if (!result.ok)
                return {
                  ok: false,
                  text: `git_show failed: ${result.stderr.trim()}`,
                };
              return {
                ok: true,
                text:
                  trim(
                    result.stdout,
                    MAX_OUTPUT,
                    'pass a path to see one file',
                  ) || `${rev} did not change ${path ?? 'any file shown'}.`,
              };
            },
          ),
        ),
    }),

    git_diff: tool({
      description: `What head changed since it left base (git diff base...head): a summary of files, then the diff, optionally for one path.${
        hint ? `${hint} Without a path, every repository that has both.` : ''
      }`,
      inputSchema: z.object({
        base: z.string().describe('e.g. main'),
        head: z.string().describe('e.g. a branch name or commit'),
        path: pathField.optional(),
      }),
      execute: ({ base, head, path }, { abortSignal }) =>
        answer(() =>
          eachFound(
            path,
            `No repository has both ${base} and ${head}.`,
            async (place, rest) => {
              const root = await realRepo(place.folder);
              const range = `${commitRev(base)}...${commitRev(head)}`;
              const paths = [
                ...(rest ? [literal(relPath(root, rest))] : []),
                ...SECRET_PATHSPECS,
              ];
              const ignored = await ignoredExcludes(
                root,
                [
                  'diff',
                  '--name-only',
                  '-z',
                  '--no-renames',
                  range,
                  '--',
                  ...paths,
                ],
                abortSignal,
              );
              if (!ignored.ok)
                return { ok: false, text: `git_diff failed: ${ignored.error}` };
              const result = await git(
                root,
                [
                  'diff',
                  ...NO_DRIVERS,
                  '--stat',
                  '--patch',
                  range,
                  '--',
                  ...paths,
                  ...ignored.excludes,
                ],
                abortSignal,
              );
              if (!result.ok)
                return {
                  ok: false,
                  text: `git_diff failed: ${result.stderr.trim()}`,
                };
              return {
                ok: true,
                text:
                  trim(
                    result.stdout,
                    MAX_OUTPUT,
                    'pass a path to see one file',
                  ) || 'No changes.',
              };
            },
          ),
        ),
    }),
  };

  /**
   * Like `each`, for revisions that may exist in only some repositories:
   * with no path, the repositories where it worked, or `none` with each
   * failure when it worked nowhere.
   */
  async function eachFound(
    path: string | undefined,
    none: string,
    body: (
      place: Place,
      rest: string | undefined,
    ) => Promise<{ ok: boolean; text: string }>,
  ): Promise<string> {
    const found = path === undefined ? null : scope.locate(path);
    if (found || places.length === 1) {
      const place = found ?? places[0];
      const { text } = await body(place, found?.rest);
      return labelled([{ place, text }]);
    }
    const results = [];
    for (const place of places)
      results.push({ place, ...(await body(place, undefined)) });
    const worked = results.filter((result) => result.ok);
    if (worked.length === 0)
      return `${none}\n${results.map((r) => `${r.place.prefix}: ${r.text}`).join('\n')}`;
    return labelled(worked);
  }
}

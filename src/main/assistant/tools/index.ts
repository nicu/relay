// The Assistant's code tools, confined to one linked repository: git, file
// reads, search (ripgrep) and structure (tree-sitter outlines for
// TypeScript, TSX and C#). Every result is trimmed for a small model's
// context. Read-only.

import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import {
  checkRev,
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
import { search } from './search';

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

/** Runs a tool body; a refusal or failure comes back as text for the model. */
async function answer(body: () => Promise<string>): Promise<string> {
  try {
    return trim(await body(), MAX_OUTPUT);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const pathField = z.string().describe('Repo-relative path, e.g. src/app.ts');

/**
 * The tools an agent may call on `repo`: list_files, read_file, search,
 * outline, git_log, git_show, git_diff. `onRead` hears each file read, for
 * the draft's basis.
 */
export function createCodeTools(
  repo: string,
  onRead: (file: string) => void,
): ToolSet {
  return {
    list_files: tool({
      description:
        'List files git knows in a folder (tracked or new, not ignored). Optional glob such as *.ts or **/*.cs.',
      inputSchema: z.object({
        dir: z.string().describe('Repo-relative folder; "." for the root'),
        glob: z.string().optional(),
      }),
      execute: ({ dir, glob }, { abortSignal }) =>
        answer(async () => {
          const { root, rel } = await resolveInRepo(repo, dir);
          const prefix = rel === '.' ? '' : `${rel}/`;
          const spec = glob
            ? `:(glob)${prefix}${glob.includes('/') ? '' : '**/'}${glob}`
            : rel;
          const result = await git(
            root,
            [
              'ls-files',
              '--cached',
              '--others',
              '--exclude-standard',
              '--',
              spec,
            ],
            abortSignal,
          );
          if (!result.ok) return `list_files failed: ${result.stderr.trim()}`;
          const files = [...new Set(result.stdout.split('\n'))].filter(
            (file) => file && refusal(file) == null,
          );
          if (files.length === 0)
            return `No files in ${dir}${glob ? ` matching ${glob}` : ''}.`;
          return firstLines(files.join('\n'), MAX_LIST, 'narrow dir or glob');
        }),
    }),

    read_file: tool({
      description: `Read a text file with line numbers, at most ${MAX_READ_LINES} lines per call. Use startLine and endLine (1-based, inclusive) for more.`,
      inputSchema: z.object({
        path: pathField,
        startLine: z.number().int().min(1).optional(),
        endLine: z.number().int().min(1).optional(),
      }),
      execute: ({ path, startLine, endLine }) =>
        answer(async () => {
          const file = await resolveInRepo(repo, path);
          const lines = (await readText(file)).split('\n');
          if (lines.at(-1) === '') lines.pop();
          if (lines.length === 0) return `${file.rel} is empty.`;
          const from = startLine ?? 1;
          if (from > lines.length)
            return `${file.rel} has ${lines.length} lines; startLine ${from} is past the end.`;
          if (endLine != null && endLine < from)
            return `endLine ${endLine} is before startLine ${from}.`;
          const to = Math.min(
            endLine ?? lines.length,
            from + MAX_READ_LINES - 1,
            lines.length,
          );
          onRead(file.rel);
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
          return `${file.rel} (lines ${from}-${to} of ${lines.length}${more})\n${body}`;
        }),
    }),

    search: tool({
      description:
        'Search file contents with a regex (ripgrep, smart case). Returns file:line:text. Optional glob such as *.ts or src/**.',
      inputSchema: z.object({
        pattern: z.string().min(1),
        glob: z.string().optional(),
      }),
      execute: ({ pattern, glob }, { abortSignal }) =>
        answer(async () => {
          if (glob?.split('/').includes('..'))
            return `${glob} is outside the repository.`;
          return search(await realRepo(repo), pattern, glob, abortSignal);
        }),
    }),

    outline: tool({
      description:
        'The structure of a TypeScript, TSX, JavaScript or C# file: classes, interfaces, functions and methods with signatures and line ranges. Cheaper than read_file.',
      inputSchema: z.object({ path: pathField }),
      execute: ({ path }) =>
        answer(async () => {
          const file = await resolveInRepo(repo, path);
          const text = await outline(file.rel, await readText(file));
          onRead(file.rel);
          return text;
        }),
    }),

    git_log: tool({
      description: `Recent commits, newest first, optionally only those touching a path. n defaults to 20, at most ${MAX_LOG}.`,
      inputSchema: z.object({
        path: pathField.optional(),
        n: z.number().int().min(1).optional(),
      }),
      execute: ({ path, n }, { abortSignal }) =>
        answer(async () => {
          const root = await realRepo(repo);
          const paths = path ? ['--', relPath(root, path)] : [];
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
    }),

    git_show: tool({
      description:
        'A commit: its message, files changed and diff, optionally only for one path.',
      inputSchema: z.object({
        rev: z.string().describe('Commit hash, branch or tag'),
        path: pathField.optional(),
      }),
      execute: ({ rev, path }, { abortSignal }) =>
        answer(async () => {
          const root = await realRepo(repo);
          const paths = path ? [relPath(root, path)] : [];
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
              checkRev(rev),
              '--',
              ...paths,
              ...SECRET_PATHSPECS,
            ],
            abortSignal,
          );
          if (!result.ok) return `git_show failed: ${result.stderr.trim()}`;
          return (
            trim(result.stdout, MAX_OUTPUT, 'pass a path to see one file') ||
            `${rev} did not change ${path ?? 'any file shown'}.`
          );
        }),
    }),

    git_diff: tool({
      description:
        'What head changed since it left base (git diff base...head): a summary of files, then the diff, optionally for one path.',
      inputSchema: z.object({
        base: z.string().describe('e.g. main'),
        head: z.string().describe('e.g. a branch name or commit'),
        path: pathField.optional(),
      }),
      execute: ({ base, head, path }, { abortSignal }) =>
        answer(async () => {
          const root = await realRepo(repo);
          const paths = path ? [relPath(root, path)] : [];
          const result = await git(
            root,
            [
              'diff',
              ...NO_DRIVERS,
              '--stat',
              '--patch',
              `${checkRev(base)}...${checkRev(head)}`,
              '--',
              ...paths,
              ...SECRET_PATHSPECS,
            ],
            abortSignal,
          );
          if (!result.ok) return `git_diff failed: ${result.stderr.trim()}`;
          return (
            trim(result.stdout, MAX_OUTPUT, 'pass a path to see one file') ||
            'No changes.'
          );
        }),
    }),
  };
}

// What the knowledge queries answer, for the window's tests: a small
// payments product, its commits, files and releases.

import type {
  CodeIssues,
  CommitRef,
  FileRef,
  IssueCode,
  IssueRef,
  KnowledgeStatus,
  SearchResult,
} from '../../../shared/knowledge/api';

export const AT = Date.parse('2026-09-18T10:00:00Z');

export const INDEXED: KnowledgeStatus = {
  phase: 'idle',
  label: null,
  done: 0,
  total: 0,
  lastRunAt: AT,
  counts: { passages: 3812 },
  error: null,
};

export const issueRef = (overrides: Partial<IssueRef> = {}): IssueRef => ({
  key: 'PAY-4',
  summary: 'Shorter bank page timeout',
  type: 'Story',
  status: 'Done',
  category: 'done',
  ...overrides,
});

export const commit = (overrides: Partial<CommitRef> = {}): CommitRef => ({
  repo: 'web',
  sha: 'a1b2c3d4e5',
  subject: 'PAY-4 time out the bank page after 20 s',
  at: AT,
  author: 'Ana',
  merged: true,
  release: { name: '2.3.0', date: '2026-09-18', released: true },
  keys: ['PAY-4'],
  files: 1,
  ...overrides,
});

export const file = (overrides: Partial<FileRef> = {}): FileRef => ({
  repo: 'web',
  path: 'src/3ds/redirect.ts',
  commits: 3,
  lastAt: AT,
  current: true,
  issues: 2,
  ...overrides,
});

export const ISSUE_CODE: IssueCode = {
  issue: issueRef(),
  commits: [commit()],
  files: [file()],
  releases: [{ name: '2.3.0', date: '2026-09-18', released: true }],
  related: [
    {
      issue: issueRef({ key: 'PAY-9', summary: 'Retry the bank page' }),
      why: ['files'],
      files: 1,
    },
  ],
  repos: ['web'],
  children: 0,
};

export const REDIRECT_HISTORY: CodeIssues = {
  repo: 'web',
  path: 'src/3ds/redirect.ts',
  commits: [commit(), commit({ sha: 'f00dfeed99', subject: 'PAY-9 retry' })],
  issues: [
    { issue: issueRef(), commits: 1 },
    {
      issue: issueRef({ key: 'PAY-9', summary: 'Retry the bank page' }),
      commits: 1,
    },
  ],
};

/** ⌘K's search: a file whose path matched, and a commit message. */
export const TIMEOUT_SEARCH: SearchResult = {
  files: [file()],
  hits: [
    {
      id: 'passage:a1b2c3d',
      kind: 'commit',
      quote: 'PAY-4 time out the bank page after 20 s',
      highlight: [[6, 14]],
      source: {
        kind: 'commit',
        label: 'a1b2c3d · web',
        repo: 'web',
        sha: 'a1b2c3d4e5',
      },
      at: AT,
      issue: issueRef(),
    },
  ],
};

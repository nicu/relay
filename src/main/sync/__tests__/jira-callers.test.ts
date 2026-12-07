// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Every place outside src/main/jira that asks Jira, and how the cache rule
// holds it (docs/data-layer.md › The cache rule). A new one fails here until
// it's named: make it a topic's fetcher, or read it through the read cache.
const CALLERS = {
  // A sync topic's fetcher: the engine's window.
  topic: {
    'features/activity.ts': 'fetchOwnActivity',
    'sync/topics/epics.ts': 'fetchEpicsChildren',
    'sync/topics/inbox.ts':
      'fetchInboxActivity fetchInvolvedKeys fetchWorkedOn searchJql',
    'sync/topics/issue-details.ts':
      'fetchEditScreenRichFields fetchIssueDetailsBatch×2 fetchIssueDevelopment fetchRemoteLinks',
    'sync/list-changes.ts': 'fetchChangedIssues',
    'sync/topics/lists.ts': 'fetchAssignedIssues fetchProjectEpics fetchTriage',
    'sync/topics/project-lists.ts': 'fetchProjectDone fetchProjectIssues',
    'sync/topics/release-lists.ts': 'fetchReleaseIssues',
    'sync/topics/status-history.ts': 'fetchStatusHistory',
    'sync/topics/statuses.ts': 'fetchProjectStatuses',
    'sync/topics/worklogs.ts': 'fetchWeekWorklogs',
  },
  // sync/read-cache.ts: answers, none and failures, restarts included.
  cache: {
    'attachments/images.ts':
      'issueAttachments.getAttachmentContent issueAttachments.getAttachmentThumbnail',
    'attachments/videos.ts':
      'fetchAttachmentRange issueAttachments.getAttachmentContent',
    'data/issue-reads.ts':
      'lookupIssueKey searchJiraText×2 searchJql searchUsers',
    'features/avatars.ts': 'net.fetch',
    'features/outbox.ts': 'fetchMoveAsks fetchTransitions',
    'sync/site-data.ts':
      'fetchCustomFields fetchDefaultAssignee fetchIssueTypes fetchLinkTypes fetchOpenSprints fetchPriorities fetchProjectVersions fetchProjects',
  },
  // Asked for by hand, each page read once: Fetch everything's Older
  // issues goes on from where it got (offline.olderBefore).
  manual: {
    'features/offline.ts': 'searchJqlPage',
  },
  // A change being sent, and the reads that keep sending it safe: what's in
  // Jira now is the point of them, so nothing cached answers.
  send: {
    'sync/ops/attachments.ts':
      'deleteAttachment issues.getIssue uploadAttachment',
    'sync/ops/comments.ts':
      'addComment deleteComment recentComments updateComment',
    'sync/ops/create.ts': 'createIssue findCreated',
    'sync/ops/fields.ts': 'editField readField',
    'sync/ops/media.ts': 'attachmentMediaId',
    'sync/ops/relations.ts': 'createIssueLink deleteIssueLink findIssueLink',
    'sync/ops/status.ts': 'assignIssue transitionTo walkTo',
    'sync/ops/worklogs.ts':
      'addWorklog deleteWorklog updateWorklog worklogsSince',
  },
  // Not reads of Jira's data: signing in, the app's bundle, its updates,
  // the Assistant's models.
  other: {
    'assistant/claude.ts': 'models.retrieve',
    'assistant/settings.ts': 'models.list',
    'features/jira-connection.ts': 'startSignIn verifyApiToken',
    'features/updates.ts': 'net.fetch',
    'windows/app-url.ts': 'net.fetch',
  },
};

/** Helpers of src/main/jira that send nothing themselves. */
const HELPERS = new Set(['mapLimit', 'countRequests']);
const main = fileURLToPath(new URL('../../', import.meta.url));

function sources() {
  return readdirSync(main, { recursive: true })
    .map((file) => String(file).split(path.sep).join('/'))
    .filter((file) => file.endsWith('.ts') && !file.includes('__tests__'))
    .map((file) => ({ file, code: readFileSync(main + file, 'utf8') }));
}

/** What src/main/jira exports that takes a client or answers later. */
function askers(files: ReturnType<typeof sources>) {
  const names = new Set<string>();
  const exported = [
    /^export async function\*? ?(\w+)/gm,
    /^export function (\w+)[^{]*?\)\s*:\s*Promise</gm,
    /^export const (\w+) = (?:async\b|[^;{]*Promise)/gm,
    /^export (?:function|const) (\w+)[^\n]*(?:\n[^\n]*){0,3}client: JiraClient/gm,
  ];
  for (const { file, code } of files) {
    if (!file.startsWith('jira/')) continue;
    for (const pattern of exported)
      for (const [, name] of code.matchAll(pattern))
        if (!HELPERS.has(name)) names.add(name);
  }
  return names;
}

const IMPORT = /import\s*\{([^}]*)\}\s*from\s*'[^']*\/jira(?:\/[\w-]+)?'/g;
const CLIENT_CALL =
  /\b(?:jira|client)\s*\.\s*([a-z]\w*)\s*\.\s*([a-z]\w*)\s*\(/g;

/** What one file asks of Jira, by name, with how many times. */
function asksOf(code: string, names: Set<string>) {
  const text = code.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/[^\n]*/g, '$1');
  const asks: string[] = [];
  for (const [, list] of text.matchAll(IMPORT)) {
    for (const entry of list.split(',')) {
      const [name, local = name] = entry.trim().split(/\s+as\s+/);
      if (!names.has(name)) continue;
      // Called here, or handed on to be.
      const uses = text
        .replace(IMPORT, '')
        .match(new RegExp(`(?<![.\\w])${local}\\b`, 'g'));
      for (let i = 0; i < (uses?.length ?? 0); i++) asks.push(name);
    }
  }
  for (const [, group, method] of text.matchAll(CLIENT_CALL))
    if (group !== 'pause') asks.push(`${group}.${method}`);
  for (const _ of text.matchAll(/\b(?:jira|client)\s*\.\s*sendRequest\b/g))
    asks.push('sendRequest');
  for (const _ of text.matchAll(/\bnet\.fetch\(/g)) asks.push('net.fetch');
  return [...new Set(asks)]
    .sort()
    .map((name) => {
      const times = asks.filter((ask) => ask === name).length;
      return times > 1 ? `${name}×${times}` : name;
    })
    .join(' ');
}

describe('whoever asks Jira', () => {
  it('is cached, a sync topic, or a change being sent', () => {
    const files = sources();
    const names = askers(files);
    const found = Object.fromEntries(
      files
        .filter(({ file }) => !file.startsWith('jira/'))
        .map(({ file, code }) => [file, asksOf(code, names)] as const)
        .filter(([, asks]) => asks),
    );
    expect(found).toEqual(Object.assign({}, ...Object.values(CALLERS)));
  });
});

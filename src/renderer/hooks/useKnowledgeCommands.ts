import { createElement } from 'react';
import { counted, formatDayMonth } from '../../shared/format';
import type { CodeIssues } from '../../shared/knowledge/api';
import { readOnce } from '../data/client';
import { Icon, Text } from '../primitives';
import { fileHistorySummary, shortSha } from '../view-models/knowledge';
import { menuOrigin, requestMenu } from './menuHost';
import { runCommand, useCommandHandler } from './useCommands';
import { issueMenuEntry } from './useIssueCandidates';
import type { MenuEntry } from './useContextMenu';

/** Most commits a file's menu lists; the newest. Its count says how many in all. */
const MENU_COMMITS = 50;

/**
 * What changed a file or folder, as a menu: Copy path; the issues whose
 * commits changed it, most commits first (each opens); then those commits,
 * newest first (each opens on its repository's site). From git alone, so
 * it's there offline.
 */
export function fileHistoryEntries(history: CodeIssues): MenuEntry[] {
  const { issues, commits, path } = history;
  const copy: MenuEntry = {
    label: 'Copy path',
    lead: createElement(Icon, { name: 'copy', size: 'sm' }),
    run: () => void runCommand('app.copyText', { text: path }),
  };
  if (!commits.length)
    return [copy, { separator: true }, { header: 'No commit changed it' }];
  const shown = commits.slice(0, MENU_COMMITS);
  return [
    copy,
    { separator: true },
    {
      header: issues.length
        ? `Issues that changed it · ${issues.length}`
        : 'No commit names an issue',
    },
    ...issues.map(({ issue, commits: count }) => ({
      ...issueMenuEntry(
        issue,
        () => void runCommand('issue.open', { key: issue.key }),
      ),
      meta: counted(count, 'commit'),
    })),
    { separator: true },
    { header: `Commits, newest first · ${commits.length}` },
    ...shown.map((commit): MenuEntry => ({
      label: commit.subject,
      lead: createElement(Icon, { name: 'commit', size: 'sm' }),
      meta: `${shortSha(commit.sha)} · ${formatDayMonth(commit.at)}`,
      metaMono: true,
      run: () =>
        void runCommand('activity.openCommit', {
          repo: commit.repo,
          sha: commit.sha,
        }),
    })),
    ...(commits.length > shown.length
      ? [
          {
            label: `${commits.length - shown.length} older not listed`,
            enabled: false,
            run: () => undefined,
          },
        ]
      : []),
  ];
}

/** Product knowledge's window commands: a file's history, as a menu where it was asked for. */
export function useKnowledgeCommands() {
  useCommandHandler('knowledge.openFile', async ({ repo, path }) => {
    const history = await readOnce('knowledgeCodeIssues', { repo, path });
    const at = menuOrigin();
    await requestMenu(
      fileHistoryEntries(history),
      at instanceof Element ? { element: at } : at,
      {
        label: `What changed ${path}`,
        search: 'Find an issue or commit…',
        banner: createElement(Text, {
          testId: 'file-history-summary',
          variant: 'meta',
          children: fileHistorySummary(history),
        }),
      },
    );
  });
}

import type { IssueDetails } from '../../shared/data/queries';
import { developmentHint } from '../../shared/issue-rail';
import { devRowViews } from '../view-models/issueRail';
import { runCommand } from './useCommands';
import { useLoaderVisible } from './useLoaderVisible';
import { useNow } from './useNow';
import { useStore } from './useStore';

const open = (url?: string) =>
  url ? () => void runCommand('app.openExternal', { url }) : undefined;

/** The rail's Development: its rows, what it says, and the first PR to open. */
export function useRailDevelopment(issueKey: string, data: IssueDetails) {
  const now = useNow();
  const connection = useStore('jira.connection');
  const dev = data.development;
  // Not fetched yet: blank, then the loader (held its minimum).
  const phase = useLoaderVisible(!dev && data.detailsSyncedAt === null);
  return {
    state: phase !== 'content' ? phase : dev ? 'ready' : 'none',
    rows: dev ? devRowViews(dev, now, open) : [],
    hint: developmentHint(
      issueKey,
      !!dev,
      connection.status === 'connected' && connection.via === 'oauth',
    ),
    onOpenPullRequest: open(dev?.pullRequests.find((pr) => pr.url)?.url),
  } as const;
}

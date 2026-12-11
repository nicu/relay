import type { IssueDetails } from '../../shared/data/queries';
import { developmentHint } from '../../shared/issue-rail';
import { devRowViews } from '../view-models/issueRail';
import { runCommand } from './useCommands';
import { useNow } from './useNow';

const open = (url?: string) =>
  url ? () => void runCommand('app.openExternal', { url }) : undefined;

/**
 * The rail's Development: its rows, what it says, and the first PR to open;
 * `none` until Jira reports something (not read yet, nothing linked, or a
 * browser sign-in, which can't read it), and the section isn't drawn.
 */
export function useRailDevelopment(issueKey: string, data: IssueDetails) {
  const now = useNow();
  const dev = data.development;
  const rows = dev ? devRowViews(dev, now, open) : [];
  return {
    state: rows.length > 0 ? 'ready' : 'none',
    rows,
    hint: developmentHint(issueKey),
    onOpenPullRequest: open(dev?.pullRequests.find((pr) => pr.url)?.url),
  } as const;
}

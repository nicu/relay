// The git rule conditions' facts (release readiness): for the issues rules
// look at, what the knowledge log's commits, refs and versions prove
// (`issuesEvidence`): flagged in a release due soon, merged but not moved,
// done but not merged. Read once per log state; nothing without git.

import type { WorkCalendar } from '../../shared/calendar';
import {
  issuesEvidence,
  type IssueEvidence,
} from '../../shared/release-readiness';
import { cachedReleaseLog } from '../data/release-queries';
import type { KnowledgeRepository } from '../db/knowledge';
import type { IssueFacts } from './facts';

export function createRuleEvidence(
  log: Pick<KnowledgeRepository, 'latestItemsOfKind' | 'logStamp'>,
) {
  const gitLog = cachedReleaseLog(log);
  return (
    facts: readonly IssueFacts[],
    { now, calendar }: { now: number; calendar: WorkCalendar },
  ): Map<string, IssueEvidence> => {
    const { commits, refs, versions, index } = gitLog();
    if (commits.length === 0 && refs.length === 0) return new Map();
    return issuesEvidence({
      issues: facts.map((issue) => ({
        key: issue.key,
        summary: issue.summary,
        status: issue.status,
        fixVersions: issue.fixVersions,
        projectKey: issue.projectKey,
        ...(issue.epicKey && {
          epic: { key: issue.epicKey, summary: issue.epicSummary ?? '' },
        }),
      })),
      versions,
      commits,
      refs,
      now,
      calendar,
      index,
    });
  };
}

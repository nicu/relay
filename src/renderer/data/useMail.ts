import type {
  MailThreadDetail,
  MailThreadFacts,
  MailThreadSummary,
} from '../../shared/mail';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** The Mail page's threads, newest first (docs/plans/email.md). */
export function useMailThreads(): ReadResult<MailThreadSummary[]> {
  return useDataQuery('mailThreads', NO_PARAMS);
}

/** One thread with its messages as text, oldest first; null when it's gone. */
export function useMailThread(id: string): ReadResult<MailThreadDetail | null> {
  return useDataQuery('mailThread', { id });
}

/** An issue's Conversations: the threads linked to it, newest first. */
export function useIssueMailThreads(
  key: string,
): ReadResult<MailThreadSummary[]> {
  return useDataQuery('issueMailThreads', { key });
}

/**
 * The facts of the threads linked to an issue, as the Assistant is given
 * them (no words of a mail), newest first.
 */
export function useIssueMailFacts(
  key: string,
  limit: number,
): ReadResult<MailThreadFacts[]> {
  return useDataQuery('mailThreadFacts', { issue: key, limit });
}

import { useEffect, useState } from 'react';
import type { MentionCandidate } from '../primitives';
import { runCommand } from './useCommands';

/** Typing settles this long before people are searched again. */
const DELAY = 200;

/**
 * People whose name contains `query`: those the app holds first (offline
 * too), then Jira's user search; with nothing typed, the people it holds
 * that show up most. Searches only while `enabled`.
 */
export function usePeopleSearch(query: string, enabled: boolean, limit = 12) {
  const [found, setFound] = useState<{
    query: string;
    people: MentionCandidate[];
  }>();
  const needle = query.trim();
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    const timer = setTimeout(
      () => {
        runCommand('people.search', { query: needle, limit })
          .then((people) => {
            if (current) setFound({ query: needle, people: people ?? [] });
          })
          .catch(() => {
            if (current) setFound({ query: needle, people: [] });
          });
      },
      needle ? DELAY : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [enabled, needle, limit]);
  return {
    people: found?.people ?? [],
    /** What's shown is for an earlier query: a newer search is on its way. */
    stale: found?.query !== needle,
  };
}

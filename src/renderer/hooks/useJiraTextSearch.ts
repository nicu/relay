import { useEffect, useState } from 'react';
import type { Issue } from '../../shared/data/models';
import { runCommand } from './useCommands';

/** Jira is asked once typing pauses this long. */
const JIRA_DELAY = 350;

/**
 * Jira's text search for `text`, once typing pauses: what isn't stored yet.
 * The result says which text it was for; an older one is still there while a
 * new one is on its way.
 */
export function useJiraTextSearch(text: string, enabled: boolean) {
  const [jira, setJira] = useState<{ query: string; issues: Issue[] }>();

  useEffect(() => {
    if (!enabled || text.length < 2) return;
    // An older answer arriving after a newer ask is dropped.
    let live = true;
    const timer = setTimeout(() => {
      runCommand('search.jira', { query: text, typing: true })
        .then((found) => {
          if (live) setJira({ query: text, issues: found?.issues ?? [] });
        })
        .catch(() => {
          if (live) setJira({ query: text, issues: [] });
        });
    }, JIRA_DELAY);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [enabled, text]);

  return jira;
}

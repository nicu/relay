import type { MentionCandidate } from '../primitives';
import { searchPeople } from '../data/jiraReads';

/**
 * What a rich text editor needs for `@`: people from main (those the app
 * holds, then Jira's search when online); the editor draws the list.
 */
export function useMentions() {
  return {
    searchMentions: (query: string): Promise<MentionCandidate[]> =>
      searchPeople(query),
  };
}

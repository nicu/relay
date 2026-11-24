import { createElement } from 'react';
import { MentionListPresenter } from '../presenters/MentionListPresenter';
import type { MentionCandidate, MentionListState } from '../primitives';
import { searchPeople } from '../data/jiraReads';

/**
 * What a rich text editor needs for `@`: people from main (those the app
 * holds, then Jira's search when online), and the list that shows them.
 */
export function useMentions() {
  return {
    searchMentions: (query: string): Promise<MentionCandidate[]> =>
      searchPeople(query),
    renderMentions: (list: MentionListState) =>
      createElement(MentionListPresenter, { list }),
  };
}

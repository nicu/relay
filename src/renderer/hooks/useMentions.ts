import { createElement } from 'react';
import { MentionListPresenter } from '../presenters/MentionListPresenter';
import type { MentionCandidate, MentionListState } from '../primitives';
import { runCommand } from './useCommands';

/**
 * What a rich text editor needs for `@`: people from main (those the app
 * holds, then Jira's search when online), and the list that shows them.
 */
export function useMentions() {
  return {
    searchMentions: async (query: string): Promise<MentionCandidate[]> =>
      (await runCommand('people.search', { query })) ?? [],
    renderMentions: (list: MentionListState) =>
      createElement(MentionListPresenter, { list }),
  };
}

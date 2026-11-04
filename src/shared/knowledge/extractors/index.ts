// Stream D's extractors: passages from Jira, commits and Markdown, then
// the concepts each passage names and the statements it makes.

import type { ItemExtractor, PassageExtractor } from '../types';
import { commitText } from './commit-text';
import { docs } from './docs';
import { jiraText } from './jira-text';
import { mentions } from './mentions';
import { statements } from './statements';

export const TEXT_EXTRACTORS: {
  items: ItemExtractor[];
  passages: PassageExtractor[];
} = {
  items: [jiraText, commitText, docs],
  passages: [mentions, statements],
};

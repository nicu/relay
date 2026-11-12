// The passage extractors: Jira issues and comments, commit messages and
// Markdown docs (a repository's, and doc snapshots), split into the
// passages search finds.

import type { ItemExtractor } from '../types';
import { commitText } from './commit-text';
import { docPages } from './doc-pages';
import { docs } from './docs';
import { jiraText } from './jira-text';

export const TEXT_EXTRACTORS: { items: ItemExtractor[] } = {
  items: [jiraText, commitText, docs, docPages],
};

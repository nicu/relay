import { createElement } from 'react';
import type { IssueSummary } from '../../shared/data/models';
import { isBlocksType, relationChoices } from '../../shared/issue-relations';
import { unlinkedMentioners } from '../../shared/mentions';
import { readIssueFields } from '../data/useIssueDetails';
import { readIssueMentions } from '../data/useIssueMentions';
import { Icon } from '../primitives';
import { nothing, type FieldMenu } from './fieldMenus/fieldMenu';
import { runCommand } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { issueMenuEntry } from './useIssueCandidates';

/** Links `other` to `key`: Relates to, unless a type is picked. */
const link = (key: string, other: Pick<IssueSummary, 'key'>) =>
  void runCommand('issue.linkMention', { key, otherKey: other.key });

/** Link as ▸ each relation, read from `key`'s side: `Blocked by NW-221`. */
const linkAs = async (
  key: string,
  other: Pick<IssueSummary, 'key'>,
): Promise<FieldMenu | null> => {
  const fields = await readIssueFields(key);
  if (!fields) return null;
  const entries: MenuEntry[] = relationChoices(fields.linkTypes).map(
    (choice) => ({
      label: `${choice.label} ${other.key}`,
      lead: createElement(Icon, {
        name: isBlocksType(choice.type) ? 'ban' : 'link',
        size: 'sm',
      }),
      run: () =>
        void runCommand('issue.linkMention', {
          key,
          otherKey: other.key,
          type: choice.type.name,
          side: choice.side,
        }),
    }),
  );
  return { entries, options: { label: `Link ${other.key} to ${key} as` } };
};

/** ⌘K's: the issues naming `key` without a link to it; a pick links it. */
const unlinked = async (key: string): Promise<FieldMenu> => {
  const mentions = await readIssueMentions(key);
  const issues = unlinkedMentioners(mentions);
  return {
    entries:
      issues.length > 0
        ? issues.map((issue) => issueMenuEntry(issue, () => link(key, issue)))
        : [
            {
              label: 'Every issue that mentions it is linked',
              enabled: false,
              run: nothing,
            },
          ],
    options: { label: `Link an issue that mentions ${key}` },
  };
};

const MENTION_LINKS = { link, linkAs, unlinked };

/**
 * Backlinks' links (docs/plans/notion-obsidian.md § 1): an issue whose text
 * names `key` linked to it with `issue.linkMention` (Relates to, or a type
 * picked from the site's), through the outbox and undo. Read as a menu
 * opens, so nothing here watches the mentions.
 */
export function useMentionLinks() {
  // Nothing here depends on a render: the same functions every time.
  return MENTION_LINKS;
}

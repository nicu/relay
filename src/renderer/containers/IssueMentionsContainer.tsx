import { useIssueMentions } from '../data/useIssueMentions';
import { menuOrigin } from '../hooks/menuHost';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { useMentionLinks } from '../hooks/useMentionLinks';
import {
  IssueMentionsPresenter,
  MentionRowPresenter,
  RelatedRowPresenter,
} from '../presenters/IssueRailPresenter';
import {
  mentionCounts,
  mentionRows,
  type MentionRow,
} from '../view-models/mentions';
import { RailListContainer } from './RailListContainer';

/**
 * An issue's Mentioned in (docs/plans/notion-obsidian.md § 1), in the rail:
 * each stored issue whose text names it, then where (its description, a
 * comment, a rich-text field) with the words around the key. One with no
 * link to it says Not linked and has Link (Relates to; ⌄ for the other
 * types), through the outbox and undo. A row opens its issue; an issue's
 * menu is the issue's own, plus Link as. Local only, so it shows offline.
 */
export function IssueMentionsContainer({ issueKey }: { issueKey: string }) {
  const mentions = useIssueMentions(issueKey);
  const links = useMentionLinks();
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  const linkAs = (other: Parameters<typeof links.link>[1]) =>
    void links
      .linkAs(issueKey, other)
      .then(
        (menu) =>
          menu && void openMenu(menu.entries, menuOrigin(), menu.options),
      );
  const rows = mentionRows(mentions.data ?? [], {
    link: (other) => links.link(issueKey, other),
    linkAs,
  });
  const counts = mentionCounts(rows);

  return (
    <IssueMentionsPresenter
      count={counts.issues}
      unlinked={counts.unlinked}
      list={
        <RailListContainer<MentionRow>
          items={rows}
          getKey={(row) => row.key}
          getLabel={(row) =>
            row.kind === 'issue'
              ? `${row.issue.key} ${row.issue.summary}`
              : row.view.text
          }
          label="Mentioned in"
          renderItem={(row, state) =>
            row.kind === 'issue' ? (
              <RelatedRowPresenter item={row.view} focused={state.focused} />
            ) : (
              <MentionRowPresenter place={row.view} focused={state.focused} />
            )
          }
          onOpen={(row) => {
            const key =
              row.kind === 'issue' ? row.issue.key : row.mention.issue?.key;
            if (key) void runCommand('issue.open', { key });
          }}
          onMenu={(row, at) => {
            const issue = row.kind === 'issue' ? row.issue : row.mention.issue;
            if (!issue) return;
            const unlinked = row.kind === 'issue' && !row.linked;
            void openMenu(
              issueMenu(
                issue.key,
                entriesFor(issue.key, { localKeys: false }),
                {
                  fields: fieldEntries(issue.key),
                  actions: unlinked
                    ? [
                        {
                          label: `Link to ${issueKey}`,
                          run: () => links.link(issueKey, issue),
                        },
                        {
                          label: 'Link as…',
                          run: () => linkAs(issue),
                        },
                      ]
                    : [],
                },
              ),
              at,
            );
          }}
        />
      }
    />
  );
}

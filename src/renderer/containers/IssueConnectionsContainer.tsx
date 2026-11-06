import { useMemo, useState } from 'react';
import type { RelatedIssue } from '../../shared/data/models';
import { useIssueMentions } from '../data/useIssueMentions';
import { useKnowledgeIssueCode } from '../data/useKnowledge';
import { menuOrigin } from '../hooks/menuHost';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { useMentionLinks } from '../hooks/useMentionLinks';
import { useStore } from '../hooks/useStore';
import {
  DevRowPresenter,
  IssueConnectionsPresenter,
  MentionRowPresenter,
  RelatedRowPresenter,
} from '../presenters/IssueRailPresenter';
import { connectionTree, type ConnectionRow } from '../view-models/connections';
import { RailTreeContainer } from './RailTreeContainer';

/**
 * An issue's Connections (docs/plans/notion-obsidian.md § 1), in the rail:
 * each issue tied to it by text (`issueMentions`) or code (product
 * knowledge), linked ones first; → or the chevron shows where (the words
 * around the key, the commits naming both). One not linked has Link
 * (Relates to; ⌄ for the other types), through the outbox and undo. An
 * issue or place opens its issue, a commit its remote; an issue's menu is
 * the issue's own, plus Link while it isn't linked.
 */
export function IssueConnectionsContainer({
  issueKey,
  links,
}: {
  issueKey: string;
  /** The issue's own links, parent and subtasks: those are linked. */
  links: readonly RelatedIssue[];
}) {
  const mentions = useIssueMentions(issueKey);
  const code = useKnowledgeIssueCode(issueKey);
  const linking = useMentionLinks();
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const { reasonStyle } = useStore('app.preferences');
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const linkAs = (otherKey: string) =>
    void linking
      .linkAs(issueKey, { key: otherKey })
      .then(
        (menu) =>
          menu && void openMenu(menu.entries, menuOrigin(), menu.options),
      );
  const link = (otherKey: string) => linking.link(issueKey, { key: otherKey });
  const roots = useMemo(
    () =>
      connectionTree(
        { mentions: mentions.data ?? [], code: code.data ?? undefined, links },
        { link, linkAs },
      ),
    // The actions only run commands; the data decides the tree.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mentions.data, code.data, links, issueKey],
  );

  return (
    <IssueConnectionsPresenter
      count={roots.length}
      tree={
        <RailTreeContainer<ConnectionRow>
          roots={roots}
          expanded={expanded}
          onExpandedChange={setExpanded}
          getLabel={(row) =>
            row.kind === 'issue'
              ? `${row.view.key} ${row.view.summary}`
              : row.kind === 'place'
                ? row.view.text
                : row.view.label
          }
          label="Connections"
          renderItem={(row, state) => {
            switch (row.kind) {
              case 'issue':
                return (
                  <RelatedRowPresenter
                    item={row.view}
                    focused={state.focused}
                    reasonStyle={reasonStyle}
                    {...(state.hasChildren
                      ? {
                          fold: {
                            expanded: state.expanded,
                            onToggle: state.toggle,
                          },
                        }
                      : { nested: true })}
                  />
                );
              case 'place':
                return (
                  <MentionRowPresenter
                    place={row.view}
                    focused={state.focused}
                    nested
                  />
                );
              case 'commit':
                return (
                  <DevRowPresenter
                    row={row.view}
                    focused={state.focused}
                    nested
                  />
                );
            }
          }}
          onOpen={(row) => {
            if (row.kind === 'commit')
              void runCommand('activity.openCommit', {
                repo: row.commit.repo,
                sha: row.commit.sha,
              });
            else void runCommand('issue.open', { key: row.issueKey });
          }}
          onMenu={(row, at) => {
            if (row.kind === 'commit') return;
            const key = row.issueKey;
            const unlinked = row.kind === 'issue' && !row.linked;
            void openMenu(
              issueMenu(key, entriesFor(key, { localKeys: false }), {
                fields: fieldEntries(key),
                actions: unlinked
                  ? [
                      { label: `Link to ${issueKey}`, run: () => link(key) },
                      { label: 'Link as…', run: () => linkAs(key) },
                    ]
                  : [],
              }),
              at,
            );
          }}
        />
      }
    />
  );
}

import { useMemo, useState } from 'react';
import type { IssueWebLink, RelatedIssue } from '../../shared/data/models';
import { useIssueMentions } from '../data/useIssueMentions';
import { useKnowledgeIssueCode } from '../data/useKnowledge';
import { menuOrigin } from '../hooks/menuHost';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { useMentionLinks } from '../hooks/useMentionLinks';
import { useStore } from '../hooks/useStore';
import { useAddLink, useWebLinks } from '../hooks/useWebLinks';
import {
  DevRowPresenter,
  IssueConnectionsPresenter,
  LinkRowPresenter,
  MentionRowPresenter,
  RelatedRowPresenter,
} from '../presenters/IssueRailPresenter';
import {
  connectionLabel,
  connectionTree,
  type ConnectionRow,
} from '../view-models/connections';
import { InlineInput } from '../primitives';
import { RailTreeContainer } from './RailTreeContainer';

/**
 * An issue's Connections (docs/plans/notion-obsidian.md § 1), in the rail:
 * what Relay finds that Jira doesn't hold. Each issue tied to it by text
 * (`issueMentions`) or code (product knowledge) and not linked; → or the
 * chevron shows where (the words around the key, the commits naming both);
 * Link (Relates to; ⌄ for the other types) links it, through the outbox
 * and undo, and it moves to Linked work. Then the links found in its text
 * or added here (+). An issue or place opens its issue, a commit its
 * remote, a link the browser; an issue's menu is the issue's own plus Link.
 */
export function IssueConnectionsContainer({
  issueKey,
  related,
  webLinks,
}: {
  issueKey: string;
  /** Linked work: its issues are left out here. */
  related: readonly RelatedIssue[];
  /** The issue's web links; Jira's are Linked work's. */
  webLinks: readonly IssueWebLink[];
}) {
  const mentions = useIssueMentions(issueKey);
  const code = useKnowledgeIssueCode(issueKey);
  const linking = useMentionLinks();
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const { reasonStyle } = useStore('app.preferences');
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const found = webLinks.filter((link) => link.source !== 'jira');
  const links = useWebLinks(issueKey, found);
  const adder = useAddLink(issueKey);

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
        {
          mentions: mentions.data ?? [],
          code: code.data ?? undefined,
          related,
          webLinks,
        },
        { link, linkAs },
      ),
    // The actions only run commands; the data decides the tree.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mentions.data, code.data, related, webLinks, issueKey],
  );

  return (
    <IssueConnectionsPresenter
      count={roots.length}
      links={links.views.length}
      onOpenAll={links.openAll}
      onAdd={() => adder.setAdding('')}
      adder={
        adder.adding !== null && (
          <InlineInput
            label="Link to add"
            placeholder="Paste a link, then press Enter"
            value={adder.adding}
            onChange={adder.setAdding}
            autoFocus
            onKeyDown={(event) => {
              if (event.key === 'Enter') adder.submit();
              if (event.key === 'Escape') adder.stopAdding();
            }}
            onBlur={adder.stopAdding}
          />
        )
      }
      tree={
        <RailTreeContainer<ConnectionRow>
          roots={roots}
          expanded={expanded}
          onExpandedChange={setExpanded}
          getLabel={connectionLabel}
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
              case 'link':
                return (
                  <LinkRowPresenter
                    link={row.view}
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
            else if (row.kind === 'link') links.open(row.view);
            else void runCommand('issue.open', { key: row.issueKey });
          }}
          onMenu={(row, at) => {
            if (row.kind === 'commit') return;
            if (row.kind === 'link') return links.menu(row.view, at);
            const key = row.issueKey;
            void openMenu(
              issueMenu(key, entriesFor(key, { localKeys: false }), {
                fields: fieldEntries(key),
                actions:
                  row.kind === 'issue'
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

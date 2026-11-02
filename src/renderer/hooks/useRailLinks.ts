import { useState } from 'react';
import type { IssueWebLink } from '../../shared/data/models';
import { linkUrl } from '../../shared/issue-rail';
import { useMutation } from '../data/useMutation';
import type { LinkView } from '../presenters/IssueRailPresenter';
import { linkView } from '../view-models/issueRail';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';

/** "Open all" opens at most this many links. */
const MAX_OPEN = 12;

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/** The rail's Links: opening them, a link's menu, and adding one (`issue.addLink`). */
export function useRailLinks(issueKey: string, links: IssueWebLink[]) {
  const openMenu = useContextMenu();
  const addLink = useMutation('issueLinkAdd');
  const removeLink = useMutation('issueLinkRemove');
  const [adding, setAdding] = useState<string | null>(null);
  useCommandHandler('issue.addLink', () => setAdding(''));
  const views = links.map(linkView);

  return {
    views,
    open: (view: LinkView) => openUrl(view.url),
    openAll: () => {
      for (const link of views.slice(0, MAX_OPEN)) openUrl(link.url);
    },
    menu: (view: LinkView, at?: { x: number; y: number }) => {
      const link = links.find((l) => l.id === view.id);
      if (!link) return;
      void openMenu(
        [
          { label: 'Open in browser', run: () => openUrl(link.url) },
          {
            label: 'Copy link',
            run: () => void runCommand('app.copyText', { text: link.url }),
          },
          ...(link.source === 'local'
            ? [
                { separator: true } as const,
                {
                  label: 'Remove',
                  run: () =>
                    void removeLink.run({ key: issueKey, id: link.id }),
                },
              ]
            : []),
        ],
        at,
      );
    },
    /** What's typed in the add-a-link field, while it's open. */
    adding,
    setAdding,
    stopAdding: () => setAdding(null),
    submit: () => {
      const url = adding?.trim();
      if (url) void addLink.run({ key: issueKey, url: linkUrl(url) });
      setAdding(null);
    },
  };
}

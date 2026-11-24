import { useState } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import type { IssueWebLink } from '../../shared/data/models';
import { linkUrl } from '../../shared/issue-rail';
import { useMutation } from '../data/useMutation';
import { type LinkView, linkView } from '../view-models/issueRail';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';

/** "Open all" opens at most this many links. */
const MAX_OPEN = 12;

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/**
 * Web links as rail rows: opening one, Open all, and a link's menu (Open in
 * browser, Copy link; Remove for one added here). Linked work draws Jira's,
 * Connections the ones added here.
 */
export function useWebLinks(issueKey: string, links: readonly IssueWebLink[]) {
  const openMenu = useContextMenu();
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
          commandEntry(
            'app.copyText',
            () => void runCommand('app.copyText', { text: link.url }),
            { label: 'Copy link' },
          ),
          ...(link.source === 'local'
            ? [
                { separator: true } as const,
                commandEntry(
                  'issues.removeWebLink',
                  () =>
                    void runCommand('issues.removeWebLink', {
                      key: issueKey,
                      id: link.id,
                    }),
                  { label: 'Remove' },
                ),
              ]
            : []),
        ],
        at,
      );
    },
  };
}

/** Adding a link here (`issues.addWebLink`): the field, while it's open. */
export function useAddLink(issueKey: string) {
  const addLink = useMutation('issueLinkAdd');
  const [adding, setAdding] = useState<string | null>(null);
  useCommandHandler('issues.addWebLink', ({ key }) => {
    if (key === issueKey) setAdding('');
  });
  return {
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

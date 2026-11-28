// Tab tools (docs/commands.md › Tabs): the pages the user keeps open as tabs
// in the title bar (an issue, Inbox, an epic…), pinned ones first, and
// changing them. They run the same `tabs.*` commands as the app, directly,
// and are never recorded for undo.

import { z } from 'zod';
import { pageTitle } from '../../../shared/pages';
import { issueOfPage, pageOf, type TabsView } from '../../../shared/tabs';
import type { McpToolDef } from '../types';
import { TAB_COMMANDS } from '../../../shared/features/tabs/operations';
import { fieldsOf, ok, tool, type McpToolDeps } from './shared';

const keys = z
  .array(z.string().min(1))
  .min(1)
  .describe('Issue keys, like ONE-12.');

export function tabTools(deps: McpToolDeps): McpToolDef[] {
  const view = () => deps.stores.get('tabs') as TabsView;

  const describe = (page: string) => {
    const { issues } = view();
    const key = issueOfPage(page);
    const issue = key ? issues[key] : undefined;
    const title = pageTitle(page, { issue });
    return {
      page,
      ...(key ? { key, status: issue?.status.name } : {}),
      kind: title.kind,
      title: title.title,
    };
  };

  const list = () => {
    const { tabs, recent } = view();
    return {
      tabs: tabs.map((tab) => ({
        id: tab.id,
        ...describe(pageOf(tab)),
        pinned: tab.pinned,
        canGoBack: tab.index > 0,
      })),
      recent: recent.slice(0, 20).map((r) => ({
        ...describe(r.page),
        viewedAt: new Date(r.at).toISOString(),
      })),
    };
  };

  return [
    tool({
      name: 'list_tabs',
      effect: 'read',
      description:
        "The pages the user keeps open as tabs in the app's title bar, in order (pinned first): each tab's id, the page it shows (an issue's `issue:ONE-12`, `my-work`, `epic:ONE-5`…, with the issue's key and status), and the pages viewed most recently. Use it to see what the user is working on right now.",
      input: {},
      run: () => ok(list()),
    }),
    tool({
      name: 'open_tabs',
      calls: ['tabs.open'],
      description:
        "Opens issues as tabs in the user's title bar, one new tab each. It doesn't switch what the user is looking at. Returns the tabs after.",
      input: { keys },
      run: async ({ keys }) => {
        for (const key of keys) {
          await deps.commands.run('tabs.open', { key }, null);
        }
        return ok(list());
      },
    }),
    tool({
      name: 'close_tabs',
      calls: ['tabs.close'],
      description:
        'Closes tabs: those showing these issues (`keys`), or by id (`ids`, as list_tabs returns them). Returns the tabs after.',
      input: fieldsOf(TAB_COMMANDS['tabs.close'], {
        keys: keys.optional().describe('Close the tabs of these issues.'),
        ids: z
          .array(z.string().min(1))
          .min(1)
          .optional()
          .describe('Tab ids, as list_tabs returns them.'),
      }),
      run: async ({ keys, ids }) => {
        if (!keys && !ids) throw new Error('Give `keys` or `ids`.');
        await deps.commands.run('tabs.close', { keys, ids }, null);
        return ok(list());
      },
    }),
    tool({
      name: 'pin_tabs',
      calls: ['tabs.setPinned'],
      description:
        'Pins issues (opening a tab on each if none shows it) or unpins their tabs. Pinned tabs lead the strip and survive "Close all".',
      input: {
        keys,
        ...fieldsOf(TAB_COMMANDS['tabs.setPinned'], {
          pinned: 'true to pin, false to unpin.',
        }),
      },
      run: async ({ keys, pinned }) => {
        for (const key of keys) {
          await deps.commands.run('tabs.setPinned', { key, pinned }, null);
        }
        return ok(list());
      },
    }),
  ];
}

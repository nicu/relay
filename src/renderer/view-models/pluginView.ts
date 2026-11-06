// A plugin's view as the page draws it (docs/plugins.md › Views): its
// sections as the list's groups, an issue row as My work's, a plain row as
// a plugin row, each row's actions as menu rows and keys. Plain functions.

import { pluginCommandId } from '../../shared/plugins/manifest';
import type {
  PluginRowContext,
  PluginViewAction,
  PluginViewData,
  PluginViewRow,
} from '../../shared/plugins/views';
import { groupKey, type TreeNode } from '../../shared/tree';
import { toViewItem, type IssueViewItem } from './issueRow';
import { PLUGIN_TONES, type PluginBadgeView } from './plugins';

/** The issue cursor's `view` for a plugin view's rows (its panel follows it). */
export const pluginViewCursor = (view: string) => `plugin-view:${view}`;

/** A plain row as `PluginViewRowPresenter` draws it. */
export interface PluginViewRowView {
  id: string;
  title: string;
  subtitle?: string;
  badge?: PluginBadgeView;
}

export type PluginViewItem =
  | { kind: 'section'; id: string; title: string; count: number }
  | {
      kind: 'issue';
      key: string;
      row: PluginViewRow;
      issue: IssueViewItem;
      /** The plugin's pill for it, after the row badges. */
      badge?: PluginBadgeView;
    }
  | { kind: 'row'; key: string; row: PluginViewRow; view: PluginViewRowView };

/** A row's key in the list: its issue's (so the issue keys act on it), else its id. */
export const plainRowKey = (id: string) => `row:${id}`;

const badgeOf = (
  view: string,
  row: PluginViewRow,
): PluginBadgeView | undefined =>
  row.badge && {
    command: view,
    text: row.badge.text,
    tone: PLUGIN_TONES[row.badge.tone],
  };

/**
 * The view's rows as the list's tree: a section with a title is a group
 * (folding as My work's); an untitled one's rows are roots. A row whose
 * issue the app holds is an issue row; any other row (one Relay doesn't
 * hold the issue of too) is a plain row.
 */
export function pluginViewTree(
  view: string,
  data: PluginViewData,
  now: number,
): TreeNode<PluginViewItem>[] {
  const used = new Set<string>();
  const nodeOf = (row: PluginViewRow): TreeNode<PluginViewItem> => {
    const issue = row.issueKey ? data.issues[row.issueKey] : undefined;
    if (issue && !used.has(issue.key)) {
      used.add(issue.key);
      const badge = badgeOf(view, row);
      return {
        key: issue.key,
        item: {
          kind: 'issue',
          key: issue.key,
          row,
          issue: toViewItem(issue, now),
          ...(badge ? { badge } : {}),
        },
      };
    }
    const key = plainRowKey(row.id);
    const subtitle = row.subtitle ?? row.issueKey;
    const badge = badgeOf(view, row);
    return {
      key,
      item: {
        kind: 'row',
        key,
        row,
        view: {
          id: row.id,
          title: row.title,
          ...(subtitle ? { subtitle } : {}),
          ...(badge ? { badge } : {}),
        },
      },
    };
  };
  return data.sections.flatMap((section) => {
    const children = section.rows.map(nodeOf);
    if (!section.title) return children;
    return [
      {
        key: groupKey(section.id),
        item: {
          kind: 'section' as const,
          id: section.id,
          title: section.title,
          count: section.rows.length,
        },
        children,
      },
    ];
  });
}

/** Every row of the view, by its key in the list. */
export function pluginViewRows(
  tree: readonly TreeNode<PluginViewItem>[],
): Map<string, Extract<PluginViewItem, { kind: 'issue' | 'row' }>> {
  const rows = new Map<
    string,
    Extract<PluginViewItem, { kind: 'issue' | 'row' }>
  >();
  const walk = (nodes: readonly TreeNode<PluginViewItem>[]) => {
    for (const node of nodes) {
      if (node.item.kind !== 'section') rows.set(node.key, node.item);
      if (node.children) walk(node.children);
    }
  };
  walk(tree);
  return rows;
}

/** What running an action on a row sends: the plugin's command, the row as its context. */
export function actionCall(
  view: string,
  row: PluginViewRow,
  action: PluginViewAction,
) {
  const plugin = view.slice(0, view.lastIndexOf('.'));
  const context: PluginRowContext = {
    view,
    row: row.id,
    keys: row.issueKey ? [row.issueKey] : [],
  };
  return {
    command: pluginCommandId(plugin, action.command),
    context,
    ...(action.params ? { params: action.params } : {}),
  };
}

/** The action a key press runs on a row: ⌥ and its letter (`event.code`, so ⌥ doesn't change it). */
export function actionForKey(
  actions: readonly PluginViewAction[],
  press: { altKey: boolean; metaKey: boolean; ctrlKey: boolean; code: string },
) {
  if (!press.altKey || press.metaKey || press.ctrlKey) return undefined;
  const letter = /^Key([A-Z])$/.exec(press.code)?.[1]?.toLowerCase();
  return letter ? actions.find((action) => action.key === letter) : undefined;
}

/** A row's actions with a key, in the key strip: `⌥F Follow up`. */
export function actionHints(actions: readonly PluginViewAction[], alt: string) {
  return actions
    .filter((action) => action.key)
    .map((action) => ({
      keys: [`${alt}${action.key!.toUpperCase()}`],
      label: action.title,
    }));
}

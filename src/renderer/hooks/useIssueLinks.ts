import { isDraftIssueKey, isLocalIssueKey } from '../../shared/new-issue';
import { useCallback } from 'react';
import type { CommandId } from '../../shared/commands';
import { inKnownProject } from '../../shared/issue-key';
import { issueUrl } from '../../shared/jira-connection';
import { LIST_KEYS, toAccelerator } from '../../shared/keymap';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import type { IssueLinkActions } from '../primitives';
import { issueAgentEntries } from './useAgentCommands';
import { issueRecipeEntries } from './useAssistantCommands';
import { plural } from '../../shared/format';
import { copyIssues, openIssues } from './openIssues';
import { assistantReady, runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useEffectiveKeymap } from './usePlatform';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { readStore, useStore } from './useStore';
import { pluginActions } from '../view-models/plugins';

export interface IssueLinkTarget extends IssueLinkActions {
  href: string;
  /**
   * Its project is one the user can browse (`jira.projects`): a key found
   * in text links only then, so a member's id never opens a missing issue.
   */
  known: boolean;
}

export interface IssueLinkOptions {
  /**
   * Peek (Space in the menu): show the issue without leaving the view. Views
   * with a preview panel pass their own; otherwise `issue.peek` shows it in
   * the panel of the list that holds it.
   */
  peek?: (key: string) => void;
}

/** A menu entry that does something (not a header or separator). */
type MenuAction = Extract<MenuEntry, { run: () => void }>;

/** The entries every menu about an issue draws from; callers arrange them. */
export interface IssueEntries {
  openInTab: MenuAction;
  /** "Open comment in browser" for a comment. */
  openInBrowser: MenuAction;
  peek: MenuAction;
  copyKey: MenuAction;
  /** "Copy link to comment" for a comment. */
  copyLink: MenuAction;
  /** Ask the Assistant ▸: its recipes, its conversation. */
  askAssistant: MenuAction;
  /** Open in ▸: an outside AI app, the issue as it is or with a recipe. */
  openIn: MenuAction;
  /** Notify me when…: a rule for this issue (docs/rules.md). */
  notifyMe: MenuAction;
}

export interface IssueEntryOptions extends IssueLinkOptions {
  /** Entries about this comment of the issue: its link instead of the issue's. */
  commentId?: string | null;
  /**
   * Show the keys a focused issue row answers to (Enter, and the lists' keys:
   * Space, ⌘↵, ⌘C, …); off for rows that don't handle them.
   */
  localKeys?: boolean;
}

/**
 * Keys a focused issue key or row answers to that the keymap doesn't hold
 * (the lists' own are in it, `LIST_KEYS`).
 */
const LOCAL_KEYS: Partial<Record<CommandId, string>> = {
  'issue.open': 'Enter',
};

/**
 * Builds an issue's menu entries, each running its command. Without a key
 * (a worklog check) they show disabled.
 */
export function useIssueEntries() {
  const keymap = useEffectiveKeymap();
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  return useCallback(
    (
      key: string | null | undefined,
      { commentId, peek, localKeys = true }: IssueEntryOptions = {},
    ): IssueEntries => {
      const accelerator = (id: CommandId) => {
        if (!localKeys && LIST_KEYS.includes(id)) return undefined;
        const binding = keymap[id];
        if (binding) return toAccelerator(binding);
        return localKeys ? LOCAL_KEYS[id] : undefined;
      };
      const comment = commentId ?? undefined;
      const entry = (
        id: CommandId,
        label: string,
        run: (key: string) => void,
      ): MenuAction => ({
        label,
        accelerator: accelerator(id),
        enabled: !!key,
        run: () => key && run(key),
      });
      return {
        // Enter opens a tab, unless it previews ("Open issues in preview").
        openInTab: entry(
          prefs.issuePreview ? 'issue.openInTab' : 'issue.open',
          'Open in tab',
          (key) => void runCommand('issue.openInTab', { key }),
        ),
        openInBrowser: entry(
          'issue.openInBrowser',
          comment ? 'Open comment in browser' : 'Open in browser',
          (key) =>
            void runCommand('issue.openInBrowser', { key, commentId: comment }),
        ),
        peek: entry('issue.peek', 'Peek', (key) =>
          peek ? peek(key) : void runCommand('issue.peek', { key }),
        ),
        copyKey: entry(
          'issue.copyKey',
          key ? `Copy ${key}` : 'Copy key',
          (key) => void runCommand('issue.copyKey', { key }),
        ),
        copyLink: entry(
          'issue.copyLink',
          comment ? 'Copy link to comment' : 'Copy link',
          (key) =>
            void runCommand('issue.copyLink', { key, commentId: comment }),
        ),
        askAssistant: {
          ...entry(
            'issue.askAssistant',
            'Ask the Assistant',
            (key) => void runCommand('issue.askAssistant', { key }),
          ),
          // Its recipes, read when it opens.
          submenu: () => (key ? issueRecipeEntries(key) : []),
        },
        openIn: {
          ...entry(
            'issue.openInAgent',
            'Open in',
            (key) => void runCommand('issue.openInAgent', { key }),
          ),
          submenu: () => (key ? issueAgentEntries(key) : []),
        },
        notifyMe: entry(
          'rules.forIssue',
          'Notify me when…',
          (key) => void runCommand('rules.forIssue', { key }),
        ),
      };
    },
    [keymap, prefs.issuePreview],
  );
}

/**
 * What a surface adds to an issue's menu. Every menu about one issue starts
 * with the same block (header, fields, open, copy, the Assistant), so each
 * of those entries is in the same place everywhere (docs/ui-structure.md ›
 * Menus); the surface's own entries come after it.
 */
export interface IssueMenuParts {
  /** Its fields' submenus (Status ▸, Priority ▸, …), right after the header. */
  fields?: MenuEntry[];
  /** The surface's actions (triage, include, pin, group…), after the block. */
  actions?: MenuEntry[];
  /** The surface's last section (a tab's Close…). */
  trailing?: MenuEntry[];
}

/**
 * An issue's whole menu: header · fields · (a draft: Publish, Discard) ·
 * Open in tab, Open in browser, Peek · Copy key, Copy link · Ask the
 * Assistant ▸, Open in ▸, the same everywhere (a draft or new issue without the
 * browser and link entries),
 * then the surface's actions and its last section. A surface changes what an
 * entry does (Inbox's Peek opens its item), never where it is.
 */
export function issueMenu(
  key: string,
  entries: IssueEntries,
  { fields = [], actions = [], trailing = [] }: IssueMenuParts = {},
): MenuEntry[] {
  // A draft or new issue isn't Jira's yet: no browser page or link; a
  // draft offers Publish and Discard after its fields.
  const local = isLocalIssueKey(key);
  const sections = [
    fields,
    isDraftIssueKey(key)
      ? [
          {
            label: 'Publish draft',
            run: () => void runCommand('issue.publishDraftAndOpen', { key }),
          },
          {
            label: 'Discard draft',
            run: () => void runCommand('issue.discardDraft', { key }),
          },
        ]
      : [],
    local
      ? [entries.openInTab, entries.peek]
      : [entries.openInTab, entries.openInBrowser, entries.peek],
    [
      ...(local ? [entries.copyKey] : [entries.copyKey, entries.copyLink]),
      ...copyAsEntries([key]),
    ],
    // Ask the Assistant only once a model is set up; outside apps always.
    assistantReady()
      ? [entries.askAssistant, entries.openIn]
      : [entries.openIn],
    // After the shared block, before the surface's own.
    [entries.notifyMe],
    pluginEntries('issue.menu', [key]),
    actions,
    trailing,
  ].filter((part) => part.length > 0);
  return [
    { header: key },
    ...sections.flatMap((part, index) => [
      ...(index > 0 ? [{ separator: true } as const] : []),
      ...part,
    ]),
  ];
}

/**
 * The menu of several selected issues (a right-click inside a selection):
 * what applies to all of them at once, each entry saying how many it acts
 * on. Its fields first, as in one issue's menu (`fields`: the selection's
 * Status, Assignee, ..., each changing every one). A draft's Publish and
 * Discard act on the drafts among them; the browser and links on those
 * Jira has.
 */
export function issuesMenu(
  keys: readonly string[],
  hrefOf: (key: string) => string,
  acceleratorFor: (id: CommandId) => string | undefined,
  fields: MenuEntry[] = [],
): MenuEntry[] {
  const all = [...new Set(keys)];
  const drafts = all.filter(isDraftIssueKey);
  const inJira = all.filter((key) => !isLocalIssueKey(key));
  const sections: MenuEntry[][] = [
    fields,
    drafts.length > 0
      ? [
          {
            label: `Publish ${plural(drafts.length, 'draft')}`,
            run: () => void publishDrafts(drafts),
          },
          {
            label: `Discard ${plural(drafts.length, 'draft')}`,
            run: () => void runCommand('issue.discardDrafts', { keys: drafts }),
          },
        ]
      : [],
    [
      {
        label: `Open ${plural(all.length, 'issue')} in tabs`,
        run: () => {
          for (const key of all) void runCommand('tabs.open', { key });
        },
      },
      ...(inJira.length > 0
        ? [
            {
              label: `Open ${plural(inJira.length, 'issue')} in browser`,
              accelerator: acceleratorFor('issue.openInBrowser'),
              run: () => openIssues(inJira, 'browser'),
            },
          ]
        : []),
    ],
    [
      {
        label: `Copy ${plural(all.length, 'key')}`,
        accelerator: acceleratorFor('issue.copyKey'),
        run: () => copyIssues(all, 'key', hrefOf),
      },
      ...(inJira.length > 0
        ? [
            {
              label: `Copy ${plural(inJira.length, 'link')}`,
              accelerator: acceleratorFor('issue.copyLink'),
              run: () => copyIssues(inJira, 'link', hrefOf),
            },
          ]
        : []),
      ...copyAsEntries(all),
    ],
    pluginEntries('selection.menu', all),
  ].filter((part) => part.length > 0);
  return [
    { header: `${all.length} selected` },
    ...sections.flatMap((part, index) => [
      ...(index > 0 ? [{ separator: true } as const] : []),
      ...part,
    ]),
  ];
}

/**
 * What plugins that are on add to an issue's menu (`issue.menu`) or a
 * selection's (`selection.menu`): a row each, run with the keys. One whose
 * process stopped shows disabled (docs/plugins.md › When a plugin stops).
 */
function pluginEntries(
  slot: 'issue.menu' | 'selection.menu',
  keys: string[],
): MenuEntry[] {
  return pluginActions(readStore('plugins.list'), slot).map((action) => ({
    label: action.title,
    enabled: !action.disabled,
    // A failure toasts from main.
    run: () =>
      void runCommand('plugins.run', {
        command: action.command,
        context: { keys },
      }).catch(() => {}),
  }));
}

/** Copy as ▸: the formats plugins add (`copy.transform`), none without them. */
function copyAsEntries(keys: string[]): MenuEntry[] {
  const formats = pluginActions(readStore('plugins.list'), 'copy.transform');
  if (formats.length === 0) return [];
  return [
    {
      label: 'Copy as',
      run: () => {},
      submenu: () =>
        formats.map((format) => ({
          label: format.title,
          enabled: !format.disabled,
          run: () =>
            void runCommand('plugins.copyAs', {
              command: format.command,
              keys,
            }).catch(() => {}),
        })),
    },
  ];
}

/** Publishes drafts together; each one Jira refuses says why, in a toast. */
async function publishDrafts(keys: string[]) {
  const outcomes = (await runCommand('issue.publishDrafts', { keys })) ?? [];
  for (const outcome of outcomes) {
    if (outcome.state === 'failed')
      void runCommand('app.toast', {
        message: `Couldn’t publish ${outcome.key}: ${outcome.error}`,
      });
  }
}

/**
 * What every issue key on screen does: click opens its page in a tab, ⌘-click
 * in the browser, and the menu offers both, Peek, and copying the key or link.
 */
export function useIssueLinks({ peek }: IssueLinkOptions = {}) {
  const connection = useStore('jira.connection');
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const site = connection.status === 'connected' ? connection.site.url : '';
  const projects = useStore('jira.projects');

  return useCallback(
    (key: string): IssueLinkTarget => ({
      href: issueUrl(site, key),
      known: inKnownProject(key, projects),
      onOpen: () => void runCommand('issue.open', { key }),
      onOpenExternal: () => void runCommand('issue.openInBrowser', { key }),
      onMenu: (at) =>
        openMenu(
          issueMenu(key, entriesFor(key, { peek }), {
            fields: fieldEntries(key),
          }),
          at,
        ),
    }),
    // The field menus are built when the menu opens, from fresh mutations.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [site, projects, openMenu, entriesFor, peek],
  );
}

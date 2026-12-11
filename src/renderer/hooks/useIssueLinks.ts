import { isDraftIssueKey, isLocalIssueKey } from '../../shared/new-issue';
import { useCallback, useLayoutEffect, useRef } from 'react';
import type { CommandId } from '../../shared/commands';
import { inKnownProject } from '../../shared/issue-key';
import { issueUrl } from '../../shared/jira-connection';
import { LIST_KEYS, toAccelerator } from '../../shared/keymap';
import type { IssueLinkActions } from '../primitives';
import { issueAgentEntries } from './useAgentCommands';
import { issueSkillEntries } from './useAssistantCommands';
import { plural } from '../../shared/format';
import { copyIssues, openIssues } from './openIssues';
import { assistantReady, runCommand } from './useCommands';
import { previewIssue } from './useIssuePreview';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useEffectiveKeymap } from './usePlatform';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { useStore } from './useStore';
import { isRunning } from '../../shared/timers';
import { commandEntry } from '../view-models/commandEntry';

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
   * with a preview panel pass their own; otherwise `issues.peek` shows it in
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
  /** Ask the Assistant ▸: its skills, its conversation. */
  askAssistant: MenuAction;
  /** Open in ▸: an outside AI app, the issue as it is or with a skill. */
  openIn: MenuAction;
  /** Notify me when…: a rule for this issue (docs/rules.md). */
  notifyMe: MenuAction;
  /** Start timer, or Stop timer while one runs on it (docs/plans/playbooks.md › Timers). */
  timer: MenuAction;
  /** Run Playbook ▸: each playbook, opening its run on the issue. */
  playbooks: MenuAction;
  /** A new branch's name for it, copied (Settings › Repositories). */
  copyBranchName: MenuAction;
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
  'issues.open': 'Enter',
};

/**
 * Builds an issue's menu entries, each running its command. Without a key
 * (a worklog check) they show disabled.
 */
export function useIssueEntries() {
  const keymap = useEffectiveKeymap();
  const { entries } = useStore('timers');
  const running = entries.filter(isRunning);
  const playbooks = useStore('playbooks');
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
      // The command's title, unless this menu words its state (a comment's
      // link, the key to copy).
      const entry = (
        id: CommandId,
        label: string | undefined,
        run: (key: string) => void,
      ): MenuAction =>
        commandEntry(id, () => key && run(key), {
          ...(label ? { label } : {}),
          accelerator: accelerator(id),
          enabled: !!key,
        });
      return {
        openInTab: entry(
          'issues.openInTab',
          undefined,
          (key) => void runCommand('issues.openInTab', { key }),
        ),
        openInBrowser: entry(
          'issues.openInBrowser',
          comment ? 'Open comment in browser' : undefined,
          (key) =>
            void runCommand('issues.openInBrowser', {
              key,
              commentId: comment,
            }),
        ),
        peek: entry('issues.peek', undefined, (key) =>
          peek ? peek(key) : void runCommand('issues.peek', { key }),
        ),
        copyKey: entry(
          'issues.copyKey',
          key ? `Copy ${key}` : undefined,
          (key) => void runCommand('issues.copyKey', { key }),
        ),
        copyLink: entry(
          'issues.copyLink',
          comment ? 'Copy link to comment' : undefined,
          (key) =>
            void runCommand('issues.copyLink', { key, commentId: comment }),
        ),
        askAssistant: {
          ...entry(
            'issues.askAssistant',
            'Ask the Assistant',
            (key) => void runCommand('issues.askAssistant', { key }),
          ),
          // Its skills, read when it opens.
          submenu: () => (key ? issueSkillEntries(key) : []),
        },
        openIn: {
          ...entry(
            'issues.openInAgent',
            'Open in',
            (key) => void runCommand('issues.openInAgent', { key }),
          ),
          submenu: () => (key ? issueAgentEntries(key) : []),
        },
        notifyMe: entry(
          'rules.forIssue',
          undefined,
          (key) => void runCommand('rules.forIssue', { key }),
        ),
        timer: running.some((timer) => timer.issueKey === key)
          ? entry(
              'timers.stop',
              undefined,
              (key) => void runCommand('timers.stop', { key }),
            )
          : entry(
              'timers.start',
              undefined,
              (key) => void runCommand('timers.start', { key, from: 'menu' }),
            ),
        copyBranchName: entry(
          'issues.copyBranchName',
          undefined,
          (key) => void runCommand('issues.copyBranchName', { key }),
        ),
        playbooks: {
          ...entry(
            'playbooks.pick',
            'Run a playbook',
            (key) => void runCommand('playbooks.pick', { key }),
          ),
          submenu: () =>
            key
              ? [
                  ...playbooks.map((one) => ({
                    label: one.name,
                    run: () =>
                      void runCommand('playbooks.open', { id: one.id, key }),
                  })),
                  { separator: true as const },
                  commandEntry(
                    'nav.playbooks',
                    () => void runCommand('nav.playbooks', undefined),
                    { label: 'Edit playbooks…' },
                  ),
                ]
              : [],
        },
      };
    },
    [keymap, running, playbooks],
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
 * An issue's whole menu: header · fields (who | where | when | links) ·
 * (a draft: Publish) · Open in tab, Open in browser, Peek · Copy key, Copy
 * link · Ask the Assistant ▸, Open in ▸, the same everywhere (a draft or new
 * issue without the browser and link entries), then the surface's actions,
 * its last section, and a draft's Discard on its own. A surface changes what an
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
          commandEntry(
            'issues.publishDraftAndOpen',
            () => void runCommand('issues.publishDraftAndOpen', { key }),
          ),
        ]
      : [],
    local
      ? [entries.openInTab, entries.peek]
      : [entries.openInTab, entries.openInBrowser, entries.peek],
    local
      ? [entries.copyKey, entries.copyBranchName]
      : [entries.copyKey, entries.copyLink, entries.copyBranchName],
    // Ask the Assistant only once a model is set up; outside apps always.
    assistantReady()
      ? [entries.askAssistant, entries.openIn]
      : [entries.openIn],
    // After the shared block, before the surface's own.
    [entries.timer, entries.playbooks, entries.notifyMe],
    actions,
    trailing,
    // What can't be had back sits apart, last.
    isDraftIssueKey(key)
      ? [
          commandEntry(
            'issues.discardDraft',
            () => void runCommand('issues.discardDraft', { key }),
          ),
        ]
      : [],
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
          commandEntry(
            'issues.publishDrafts',
            () => void publishDrafts(drafts),
            {
              label: `Publish ${plural(drafts.length, 'draft')}`,
            },
          ),
        ]
      : [],
    [
      commandEntry(
        'issues.openInTab',
        () => {
          for (const key of all) void runCommand('tabs.open', { key });
        },
        { label: `Open ${plural(all.length, 'issue')} in tabs` },
      ),
      ...(inJira.length > 0
        ? [
            commandEntry(
              'issues.openInBrowser',
              () => openIssues(inJira, 'browser'),
              {
                label: `Open ${plural(inJira.length, 'issue')} in browser`,
                accelerator: acceleratorFor('issues.openInBrowser'),
              },
            ),
          ]
        : []),
    ],
    [
      commandEntry('issues.copyKey', () => copyIssues(all, 'key', hrefOf), {
        label: `Copy ${plural(all.length, 'key')}`,
        accelerator: acceleratorFor('issues.copyKey'),
      }),
      ...(inJira.length > 0
        ? [
            commandEntry(
              'issues.copyLink',
              () => copyIssues(inJira, 'link', hrefOf),
              {
                label: `Copy ${plural(inJira.length, 'link')}`,
                accelerator: acceleratorFor('issues.copyLink'),
              },
            ),
          ]
        : []),
    ],
    // What can't be had back sits apart, last.
    drafts.length > 0
      ? [
          commandEntry(
            'issues.discardDrafts',
            () => void runCommand('issues.discardDrafts', { keys: drafts }),
            { label: `Discard ${plural(drafts.length, 'draft')}` },
          ),
        ]
      : [],
  ].filter((part) => part.length > 0);
  return [
    { header: `${all.length} selected` },
    ...sections.flatMap((part, index) => [
      ...(index > 0 ? [{ separator: true } as const] : []),
      ...part,
    ]),
  ];
}

/** Publishes drafts together; each one Jira refuses says why, in a toast. */
async function publishDrafts(keys: string[]) {
  const outcomes = (await runCommand('issues.publishDrafts', { keys })) ?? [];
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
  // The field menus are built when the menu opens, from this render's
  // mutations and site fields, without changing every link each render.
  const latestFieldEntries = useRef(fieldEntries);
  useLayoutEffect(() => {
    latestFieldEntries.current = fieldEntries;
  });

  return useCallback(
    (key: string): IssueLinkTarget => ({
      href: issueUrl(site, key),
      known: inKnownProject(key, projects),
      onOpen: () => void runCommand('issues.open', { key }),
      onOpenInTab: () => void runCommand('issues.open', { key, tab: true }),
      onOpenExternal: () => void runCommand('issues.openInBrowser', { key }),
      onPreview: (element) => previewIssue(key, element),
      onMenu: (at) =>
        openMenu(
          issueMenu(key, entriesFor(key, { peek }), {
            fields: latestFieldEntries.current(key),
          }),
          at,
        ),
    }),
    [site, projects, openMenu, entriesFor, peek],
  );
}

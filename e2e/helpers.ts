import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CommandId,
  CommandParams,
  CommandResult,
} from '../src/shared/commands';
import type { IssueListView } from '../src/shared/data/topics';
import type { DemoSeed } from '../src/shared/demo-seed';
import type { Rule } from '../src/shared/rules/model';
import type { Preferences } from '../src/shared/settings';
import { expect } from './app';

/**
 * ⌘ where the app is a Mac, Ctrl elsewhere: `press(page, 'Mod+K')`. The app's
 * platform, not the computer's: the Guide's shots run a Mac's frame anywhere.
 */
export async function press(page: Page, keys: string) {
  const mac =
    (await page.evaluate(() => document.documentElement.dataset.platform)) ===
    'macos';
  await page.keyboard.press(keys.replace('Mod', mac ? 'Meta' : 'Control'));
}

/** ⌘ or Ctrl, as a click's modifier: the app's platform's. */
export async function modKey(page: Page): Promise<'Meta' | 'Control'> {
  const mac =
    (await page.evaluate(() => document.documentElement.dataset.platform)) ===
    'macos';
  return mac ? 'Meta' : 'Control';
}

/**
 * Each page by its command, and what shows when it has (⌘1–⌘9 are the
 * tabs', by place: `tabs.showAt`).
 */
export const PAGES = {
  inbox: ['nav.inbox', 'inbox-page'],
  myWork: ['nav.myWork', 'issues-view-title'],
  triage: ['nav.triage', 'issues-view-title'],
  timesheet: ['nav.timesheet', 'week-header'],
  releases: ['nav.releases', 'issues-view-title'],
  // Only once a model is set up (`assistantOn`).
  assistant: ['nav.assistant', 'chat-header'],
  activity: ['nav.activity', 'activity-page'],
  rules: ['nav.rules', 'rules-page'],
  // Only once a model is set up (`assistantOn`).
  skills: ['nav.skills', 'skills-page'],
} as const;

export type PageName = keyof typeof PAGES;

/** The pages that show without a model set up (`assistantOn`). */
export const PAGES_WITHOUT_MODEL = (Object.keys(PAGES) as PageName[]).filter(
  (name) => name !== 'assistant' && name !== 'skills',
);

export async function show(page: Page, name: PageName) {
  const [how, shown] = PAGES[name];
  await openPage(page, how);
  await expect(page.getByTestId(shown).first()).toBeVisible();
}

/** A page by its command (`nav.rules`). */
export async function openPage(page: Page, how: (typeof PAGES)[PageName][0]) {
  await run(page, how);
}

/** The Errors page (no shortcut of its own), from the palette's Go To. */
export async function showErrors(page: Page) {
  await palette(page, 'Errors');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('list-page-header-heading')).toHaveText(
    'Errors',
  );
}

/**
 * Runs a command by id in the window, as a click or a shortcut would (a
 * main command, or one main hands to the window).
 */
export const run = <K extends CommandId>(
  page: Page,
  id: K,
  params?: CommandParams<K>,
) =>
  page.evaluate(
    ({ id, params }) => window.relay.commands.run(id, params as never),
    { id: id as CommandId, params },
  ) as Promise<CommandResult<K>>;

/**
 * Stores what the demo never makes (a rule's ask, an MCP request, issues on
 * a list), as a sync or a tool would, and announces it: `demo.seed`, demo
 * mode's only (src/main/demo/seed-command.ts). Never write the database
 * while main has it open: no window would hear of it.
 */
export const seed = (page: Page, what: DemoSeed) =>
  run(page, 'demo.seed', what);

/** What demo mode handed the system instead of doing it (src/main/outbound/). */
export interface OutboundRecord {
  kind: string;
  target: string;
}

/**
 * What demo mode recorded instead of handing it to the system so far: links
 * opened (`open`), AI apps, files shown (`openPath`, `showItem`), the login
 * item, the shortcut, notifications, a relaunch (docs/testing.md).
 */
export const outbound = (app: ElectronApplication) =>
  app.evaluate(() =>
    (
      globalThis as unknown as Record<
        string,
        { records(): { kind: string; target: string }[] }
      >
    ).__relayOutbound.records(),
  ) as Promise<OutboundRecord[]>;

/** The app has opened on its first page. */
export const ready = (page: Page) =>
  expect(page.getByTestId('inbox-item').first()).toBeVisible();

// One of many, by which issue it's about.
const ofIssue = (page: Page, id: string, key: string) =>
  page.locator(`[data-testid="${id}"][data-issue-key="${key}"]`);
export const inboxRow = (page: Page, key: string) =>
  ofIssue(page, 'inbox-item', key);
export const issueRow = (page: Page, key: string) =>
  ofIssue(page, 'issue-row', key);
export const issueCard = (page: Page, key: string) =>
  ofIssue(page, 'issue-card', key);

/**
 * What the issue shown says about itself: its title, and its fields as
 * chips under it (a peek's, Inbox's) or its rail's Details (its own page):
 * there the row's value, the button that opens the field's menu
 * (`fieldTestId` and `-value`).
 */
export const issueHead = (page: Page) => page.getByTestId('issue-panel-header');
const issueField = (page: Page, id: string) =>
  page.locator(
    `[data-testid="issue-panel-header"] [data-testid="${id}"], [data-testid="issue-details"] [data-testid="${id}-value"]`,
  );
export const issueStatus = (page: Page) => issueField(page, 'issue-status');
export const issueAssignee = (page: Page) => issueField(page, 'issue-assignee');
export const issuePriority = (page: Page) => issueField(page, 'issue-priority');

export const toast = (page: Page) => page.getByTestId('toast-message');

/**
 * Dismisses the dialog of a notice that asks (`notify.post` with `sticky`:
 * a change Jira refused, a new branch's playbook), once it shows with
 * `title`, so its scrim doesn't take the clicks that follow.
 */
export async function dismissNotice(page: Page, title: string | RegExp) {
  const dialog = page.getByTestId('notice-dialog');
  await expect(dialog).toContainText(title);
  await page.getByTestId('notice-dialog-cancel').click();
  await expect(dialog).toHaveCount(0);
}

/** Undoes the last step, and sees that it was the one meant. */
export async function undo(page: Page, what: string | RegExp) {
  await press(page, 'Mod+Z');
  await expect(toast(page)).toContainText('Undone:');
  await expect(toast(page)).toContainText(what);
}

/** Redoes the last undone step, and sees that it was the one meant. */
export async function redo(page: Page, what: string | RegExp) {
  await press(page, 'Mod+Shift+Z');
  await expect(toast(page)).toContainText('Redone:');
  await expect(toast(page)).toContainText(what);
}

/** Opens `key` on its own page, from My work. */
export async function openIssue(page: Page, key: string) {
  await show(page, 'myWork');
  await issueRow(page, key).dblclick();
  await expect(page.getByTestId('issue-header-key')).toHaveText(key);
}

/** A comment in the issue's thread shown, by what it says. */
export const comment = (page: Page, text: string) =>
  page.getByTestId('comment').filter({ hasText: text });

/** Writes a comment in the issue page's composer and sends it. */
export async function writeComment(page: Page, text: string) {
  await page.getByTestId('editor-comment').click();
  await page.keyboard.type(text);
  await page.getByTestId('issue-composer-comment').click();
}

/**
 * A tab of the title bar's strip, by its name (a pinned tab shows only its
 * icon, so not by the words it shows).
 */
export const stripTab = (page: Page, text: string | RegExp) =>
  page.getByTestId('strip-tab').and(page.getByRole('tab', { name: text }));

/** The tab the window shows. */
export const shownTab = (page: Page) =>
  page.locator('[data-testid="strip-tab"][aria-selected="true"]');

/** Picks a row of the menu showing. */
export const pick = (page: Page, item: string) =>
  page.getByTestId(`menu-item-${item}`).click();

/**
 * An issue header's control that waits in its ⋯ (Customize toolbar,
 * docs/toolbars.md: Attach file, Copy link, Open in browser): the ⋯, then
 * its row (`attach-file`).
 */
export async function issueMenu(page: Page, item: string) {
  await page.getByTestId('issue-header-more').first().click();
  await pick(page, item);
}

/** Clicks a chip of the issue shown, then its menu's row. */
export async function choose(page: Page, chip: Locator, item: string) {
  await chip.click();
  await pick(page, item);
}

/** The sidebar's footer: the sync status, the errors and review badges. */
export const sidebarStatus = (page: Page) => page.getByTestId('sidebar-status');

/** How many changes wait for Jira, as the sidebar's footer says. */
export const waiting = (page: Page) =>
  sidebarStatus(page).getByTestId('sync-status-count');

export const openEpic = async (page: Page, id: string) => {
  await page.locator(`[data-testid="sidebar-epic"]`).first().waitFor();
  await page
    .locator(`[data-testid="sidebar-epic"][data-epic-id$="${id}"]`)
    .click();
  await expect(page.getByTestId('epic-page')).toBeVisible();
};

export const boardColumn = (page: Page, title: string) =>
  page
    .getByTestId('board-column')
    .filter({ has: page.getByTestId('board-column-title').getByText(title) });

/** Northwind's row in the sidebar's Projects (the demo also has Shipping). */
export const northwind = (page: Page) =>
  page.locator('[data-testid="sidebar-project"][data-project-key="NW"]');

/** Types into the palette, opening it first. */
export async function palette(page: Page, query: string) {
  await press(page, 'Mod+K');
  await page.getByTestId('command-palette-input').fill(query);
}

/** Runs the palette's best match for `query`, as ↵ would. */
export async function paletteRun(page: Page, query: string) {
  await palette(page, query);
  await page.keyboard.press('Enter');
}

/** The preferences as main has them now (store `app.preferences`). */
export const preferences = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as {
        relay: { stores: { get(id: string): Preferences } };
      }
    ).relay.stores.get('app.preferences'),
  );

export const paletteIssue = (page: Page, key: string) =>
  page.locator(`[data-testid="palette-item"][data-item-id$=":${key}"]`);

/**
 * Every row of the error log, as stored (the Errors page's source): read
 * only, beside main's connection, never written.
 */
export function storedErrors(folder: string) {
  const file = readdirSync(folder, { recursive: true, encoding: 'utf8' }).find(
    (name) => path.basename(name) === 'relay.db',
  );
  if (!file) throw new Error('The demo has no database.');
  const db = new DatabaseSync(path.join(folder, file), { readOnly: true });
  db.exec('PRAGMA busy_timeout = 5000');
  try {
    return db.prepare('SELECT * FROM error_log').all();
  } finally {
    db.close();
  }
}

type JiraAction =
  | { do: 'transition'; to: { id: string; name: string } }
  | { do: 'comment'; text: string }
  | { do: 'set_field'; field: string; value: string }
  | { do: 'add_to_release'; version: string };

/**
 * A rule saved as the app saves one, at the top of the list, not undoable.
 * `apply`: Inbox's stored changes are decided again with it, as Create
 * rule's Apply to these does.
 */
export const addRule = (page: Page, rule: Rule, apply = false) =>
  page.evaluate(
    ([rule, apply]) =>
      (
        window as unknown as {
          relay: {
            data: {
              mutate(
                name: string,
                params: unknown,
                options: unknown,
              ): Promise<unknown>;
            };
          };
        }
      ).relay.data.mutate('ruleCreate', { rule, apply }, { undoable: false }),
    [rule, apply] as const,
  );

/**
 * A rule that wants a Jira change, and what it leaves after a sync: an ask.
 * Rules only ask on a sync, which the demo never has, so the rule is saved as
 * the app saves one and its ask seeded as the engine stores it; the review
 * then reads it like any other (never Inbox).
 */
export async function ruleAsks(page: Page, key: string, action: JiraAction) {
  const id = `e2e-${key}-${action.do}`;
  await addRule(page, {
    id,
    name: 'Wants a Jira change',
    enabled: true,
    when: { kind: 'state' },
    event: { match: 'all', conditions: [] },
    if: {
      match: 'all',
      conditions: [{ field: 'status', op: 'is', value: ['In Progress'] }],
    },
    // oxlint-disable-next-line unicorn/no-thenable -- a rule's Then, as it's stored.
    then: [action],
    options: { stopOnMatch: false },
  });
  await seed(page, {
    ruleAsks: [{ id: `ask:${id}`, ruleId: id, issueKey: key, action }],
  });
}

/**
 * An MCP client's write waiting for approval, seeded as `writeOrAsk` stores
 * one: a comment on `key` (the demo serves no MCP client).
 */
export const mcpRequest = (
  page: Page,
  { id, key, body }: { id: string; key: string; body: string },
) =>
  seed(page, {
    mcpRequests: [
      {
        id,
        clientId: 'claude',
        clientLabel: 'Claude Code',
        tool: 'add_comment',
        args: { key, body },
        call: { mutation: 'issueCommentAdd', params: { key, body } },
        summary: `Comment on ${key}: “${body}”`,
      },
    ],
  });

/** An MCP client proposes a comment on NW-118, as `propose_changes` does. */
export const propose = (page: Page) =>
  run(page, 'changes.propose', {
    source: { kind: 'mcp', label: 'Claude Code' },
    ops: [
      {
        kind: 'comment',
        issueKey: 'NW-118',
        body: 'Unknown codes show the row in red.',
        quote: 'unknown codes show in red',
      },
    ],
    sourceText: 'Standup: on NW-118 unknown codes show in red now.',
    scope: 'known',
  });

/** A list's group header, by its title (Releases' shipped, current, next). */
export const group = (page: Page, title: string) =>
  page.getByTestId('group-header').filter({
    has: page.getByTestId('group-header-title').getByText(title, {
      exact: true,
    }),
  });

/** Tags, under a role's root, of what it's made of: its test ids in order. */
export const structure = (root: Locator) =>
  root.evaluate((element) => {
    const ids = (node: Element): string[] =>
      [...node.children].flatMap((child) => {
        const id = child.getAttribute('data-testid');
        return id ? [id] : ids(child);
      });
    return ids(element);
  });

/**
 * What says two elements are the same component: the same tag, the same
 * base class (a CSS module's class is one component's, so this names no
 * value and stays true through a move), and its box's height.
 */
export const look = (root: Locator) =>
  root.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      tag: element.tagName,
      component: element.classList[0] ?? '',
      height: Math.round(element.getBoundingClientRect().height),
      font: `${style.fontSize} ${style.fontWeight}`,
    };
  });

/**
 * Main's next dialog answered with its first button, as the user would click
 * it: a window's change that widens access asks first (docs/security.md).
 */
export const approveNextDialog = (app: ElectronApplication) =>
  app.evaluate(({ dialog }) => {
    const original = dialog.showMessageBox;
    dialog.showMessageBox = (async () => {
      dialog.showMessageBox = original;
      return { response: 0, checkboxChecked: false };
    }) as typeof original;
  });

/** A plugin Relay ships, turned on (each is off until then); turning it on asks first. */
export async function pluginOn(
  page: Page,
  app: ElectronApplication,
  plugin: string,
  access: 'read' | 'read-write' = 'read',
) {
  await approveNextDialog(app);
  await run(page, 'plugins.setAccess', { plugin, access });
}

/**
 * A model set up (the demo has none), so the Assistant's pages and commands
 * show, on a local endpoint nothing answers on. Its address asks first.
 */
export async function assistantOn(page: Page, app: ElectronApplication) {
  await approveNextDialog(app);
  await run(page, 'settings.set', {
    key: 'assistant',
    value: {
      provider: 'openai-compatible',
      baseUrl: 'http://127.0.0.1:9/v1',
      model: 'demo',
    },
  });
}

/**
 * An issue on Triage: the issue free, and on the list a sync would have put
 * it on (the demo's seed has none, and never syncs).
 */
export async function offerToTriage(page: Page, key: string) {
  await openIssue(page, key);
  await choose(page, issueAssignee(page), 'unassigned');
  await putOn(page, 'triage', [key]);
}

/** Stored issues put on a list, in this order, as a sync would. */
export const putOn = (page: Page, list: IssueListView, keys: string[]) =>
  seed(page, { lists: [{ list, keys }] });

/**
 * Sets the window's size, then waits until the page has it and has laid
 * out at it: no fixed wait after a resize.
 */
export async function resize(
  app: ElectronApplication,
  page: Page,
  width: number,
  height: number,
) {
  const [contentWidth, contentHeight, zoom] = await app.evaluate(
    ({ BrowserWindow }, [width, height]) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.isVisible());
      if (!window) throw new Error('No window is shown to resize.');
      window.setSize(width, height);
      const [w, h] = window.getContentSize();
      return [w, h, window.webContents.getZoomFactor()];
    },
    [width, height],
  );
  await page.waitForFunction(
    ([w, h, zoom]) =>
      Math.abs(innerWidth * zoom - w) <= 1 &&
      Math.abs(innerHeight * zoom - h) <= 1,
    [contentWidth, contentHeight, zoom],
  );
  // Two frames: what observes the size has drawn at it.
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
}

/**
 * Presses on `target` (`at` px down from its top, else its middle), drags it
 * `dx`, `dy` px in small steps, and lets go: a drag with the mouse.
 */
export async function dragBy(
  page: Page,
  target: Locator,
  dx: number,
  dy: number,
  at?: number,
) {
  const box = await target.boundingBox();
  if (!box) throw new Error('Nothing to drag: it isn’t shown.');
  const x = box.x + box.width / 2;
  const y = box.y + (at ?? box.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

/** How tall the Timesheet's grid draws an hour, in px. */
export async function hourHeight(page: Page) {
  const hours = page.getByTestId('week-hour');
  const [first, second] = [
    await hours.nth(0).boundingBox(),
    await hours.nth(1).boundingBox(),
  ];
  if (!first || !second) throw new Error('No hours on the grid.');
  return second.y - first.y;
}

/**
 * Whether Relay counts as in front (docs/plans/notifications.md): a window
 * Playwright drives is rarely the system's focused one, so main's check
 * (`BrowserWindow.getFocusedWindow`) answers as the test says.
 */
export const inFront = (app: ElectronApplication, focused: boolean) =>
  app.evaluate(({ BrowserWindow }, focused) => {
    Object.defineProperty(BrowserWindow, 'getFocusedWindow', {
      configurable: true,
      writable: true,
      value: () =>
        focused
          ? (BrowserWindow.getAllWindows().find((win) => win.isVisible()) ??
            null)
          : null,
    });
  }, focused);

/**
 * A new branch in the demo's linked repository (`repos/northwind`), after
 * a first read so it's new to the git watcher, then read again: its offer
 * is made by the time this returns.
 */
export async function cutBranch(page: Page, folder: string, name: string) {
  await run(page, 'git.rescan');
  execFileSync('git', ['branch', name], {
    cwd: path.join(folder, 'repos', 'northwind'),
  });
  await run(page, 'git.rescan');
}

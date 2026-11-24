import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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

/** The pages, by their shortcut (`keymap.ts`), and what shows when they have. */
export const PAGES = {
  inbox: ['Mod+1', 'inbox-header'],
  myWork: ['Mod+2', 'issues-view-title'],
  timesheet: ['Mod+3', 'week-header'],
  activity: ['Mod+4', 'activity-page'],
  // Only once a model is set up (`assistantOn`).
  assistant: ['Mod+5', 'assistant-header'],
  rules: ['Mod+6', 'rules-page'],
  // Only once a model is set up (`assistantOn`).
  skills: ['Mod+7', 'rules-page'],
  triage: ['Mod+8', 'issues-view-title'],
  releases: ['Mod+9', 'issues-view-title'],
} as const;

export type PageName = keyof typeof PAGES;

/** The pages that show without a model set up (`assistantOn`). */
export const PAGES_WITHOUT_MODEL = (Object.keys(PAGES) as PageName[]).filter(
  (name) => name !== 'assistant' && name !== 'skills',
);

export async function show(page: Page, name: PageName) {
  const [keys, shown] = PAGES[name];
  await press(page, keys);
  await expect(page.getByTestId(shown).first()).toBeVisible();
}

/** The Errors page (no shortcut of its own), from the palette's Go To. */
export async function showErrors(page: Page) {
  await palette(page, 'Errors');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('list-page-header-heading')).toHaveText(
    'Errors',
  );
}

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

/** What the issue shown says about itself: its chips under the title. */
export const issueHead = (page: Page) => page.getByTestId('issue-panel-head');
export const issueStatus = (page: Page) =>
  issueHead(page).getByTestId('issue-status');
export const issueAssignee = (page: Page) =>
  issueHead(page).getByTestId('issue-assignee');
export const issuePriority = (page: Page) =>
  issueHead(page).getByTestId('issue-priority');

export const toast = (page: Page) => page.getByTestId('toast-message');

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
  await expect(page.getByTestId('issue-page-header-key')).toHaveText(key);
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

export const paletteIssue = (page: Page, key: string) =>
  page.locator(`[data-testid="palette-item"][data-item-id$=":${key}"]`);

function database(folder: string) {
  const file = readdirSync(folder, { recursive: true, encoding: 'utf8' }).find(
    (name) => path.basename(name) === 'relay.db',
  );
  if (!file) throw new Error('The demo has no database.');
  const db = new DatabaseSync(path.join(folder, file));
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}

/** Every row of the error log, as stored (the Errors page's source). */
export function storedErrors(folder: string) {
  const db = database(folder);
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
 * A rule that wants a Jira change, and what it leaves after a sync: an ask.
 * Rules only ask on a sync, which the demo never has, so the rule is saved as
 * the app saves one and its ask stored as the engine stores it; Inbox then
 * reads it like any other.
 */
export async function ruleAsks(
  page: Page,
  folder: string,
  key: string,
  action: JiraAction,
) {
  const id = `e2e-${key}-${action.do}`;
  await page.evaluate(
    ([id, action]) => {
      const { data } = (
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
      ).relay;
      return data.mutate(
        'ruleCreate',
        {
          rule: {
            id,
            name: 'Wants a Jira change',
            enabled: true,
            when: { kind: 'state' },
            event: { match: 'all', conditions: [] },
            if: {
              match: 'all',
              conditions: [
                { field: 'status', op: 'is', value: ['In Progress'] },
              ],
            },
            // oxlint-disable-next-line unicorn/no-thenable -- a rule's Then, as it's stored.
            then: [action],
            options: { stopOnMatch: false },
          },
        },
        { undoable: false },
      );
    },
    [id, action] as const,
  );
  const db = database(folder);
  try {
    db.prepare(
      `INSERT INTO rule_asks (id, rule_id, issue_key, action, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(`ask:${id}`, id, key, JSON.stringify(action), Date.now());
  } finally {
    db.close();
  }
  await page.reload();
  await ready(page);
}

/**
 * An MCP client's write waiting for approval, stored as `writeOrAsk` stores
 * one: a comment on `key` (the demo serves no MCP client). The page reloads
 * so the review reads it.
 */
export async function mcpRequest(
  page: Page,
  folder: string,
  { id, key, body }: { id: string; key: string; body: string },
) {
  const db = database(folder);
  try {
    db.prepare(
      `INSERT INTO mcp_requests
         (id, client_id, client_label, tool, args, call, summary, status, created_at)
       VALUES (?, 'claude', 'Claude Code', 'add_comment', ?, ?, ?, 'pending', ?)`,
    ).run(
      id,
      JSON.stringify({ key, body }),
      JSON.stringify({ mutation: 'issueCommentAdd', params: { key, body } }),
      `Comment on ${key}: “${body}”`,
      Date.now(),
    );
  } finally {
    db.close();
  }
  await page.reload();
  await ready(page);
}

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

/** Runs a command by id in the window, as a click or a shortcut would. */
const run = (page: Page, id: string, params: unknown) =>
  page.evaluate(
    (command) =>
      (
        window as unknown as {
          relay: {
            commands: { run(id: string, params: unknown): Promise<unknown> };
          };
        }
      ).relay.commands.run(command.id, command.params),
    { id, params },
  );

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

/** Sets a preference, as Settings' control would. */
export const setPreference = (page: Page, key: string, value: unknown) =>
  run(page, 'settings.set', { key, value });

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
 * An issue on Triage: the issue free, and on the list a
 * sync would have put it on (the demo's seed has none, and never syncs).
 */
export async function offerToTriage(page: Page, folder: string, key: string) {
  await openIssue(page, key);
  await choose(page, issueAssignee(page), 'unassigned');
  const db = database(folder);
  try {
    db.prepare(
      `INSERT OR REPLACE INTO issue_lists (list, issue_key, position)
       VALUES ('triage', ?, 0)`,
    ).run(key);
  } finally {
    db.close();
  }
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

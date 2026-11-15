// Triage's suggestions and Inbox's Quiet reviewer on the demo, offline
// (docs/plans/triage-suggestions.md). The demo stores their issues on no
// page (src/main/demo/evidence-triage.ts): each test follows Northwind and
// puts them where a sync would have (Triage's list, the involved set).

import type { Page } from '@playwright/test';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from '../app';
import { issueRow, press, ready, show, toast, undo } from '../helpers';

/** Puts stored issues on a list, as a sync would. */
function putOn(folder: string, list: string, keys: string[]) {
  const file = readdirSync(folder, { recursive: true, encoding: 'utf8' }).find(
    (name) => path.basename(name) === 'relay.db',
  );
  if (!file) throw new Error('The demo has no database.');
  const db = new DatabaseSync(path.join(folder, file));
  db.exec('PRAGMA busy_timeout = 5000');
  try {
    const insert = db.prepare(
      `INSERT OR REPLACE INTO issue_lists (list, issue_key, position)
       VALUES (?, ?, ?)`,
    );
    keys.forEach((key, i) => insert.run(list, key, i));
  } finally {
    db.close();
  }
}

type Bridge = {
  relay: {
    commands: { run(id: string, params: unknown): Promise<unknown> };
    data: { mutate(name: string, params: unknown): Promise<unknown> };
  };
};

const run = (page: Page, id: string, params?: unknown) =>
  page.evaluate(
    (command) =>
      (window as unknown as Bridge).relay.commands.run(
        command.id,
        command.params,
      ),
    { id, params },
  );

const suggestion = (page: Page, kind: string) =>
  page.locator(`[data-testid="triage-suggestion"][data-kind="${kind}"]`);

/** Northwind followed, and these issues on Triage. */
async function onTriage(page: Page, folder: string, keys: string[]) {
  await ready(page);
  await run(page, 'projects.follow', { key: 'NW' });
  putOn(folder, 'triage', keys);
  await show(page, 'triage');
  for (const key of keys) await expect(issueRow(page, key)).toBeVisible();
}

test('Triage suggests an epic and an assignee with their evidence; Accept, Undo, Dismiss', async ({
  page,
  folder,
}) => {
  await onTriage(page, folder, ['NW-310', 'NW-312']);

  // ✦ on the row that has suggestions; nothing on the one that hasn't.
  await expect(
    issueRow(page, 'NW-310').getByTestId('issue-row-suggested'),
  ).toBeVisible();
  await expect(
    issueRow(page, 'NW-312').getByTestId('issue-row-suggested'),
  ).toHaveCount(0);

  // The issue's panel: Suggested, each with what makes it.
  await issueRow(page, 'NW-310').click();
  await expect(page.getByTestId('triage-suggestions')).toBeVisible();
  await expect(
    suggestion(page, 'epic').getByTestId('triage-suggestion-title'),
  ).toHaveText('Epic · Refunds v2');
  await expect(
    suggestion(page, 'epic').getByTestId('triage-suggestion-evidence').first(),
  ).toHaveText('NW-301 and NW-302, which it links, are in Refunds v2.');
  await expect(
    suggestion(page, 'assignee').getByTestId('triage-suggestion-title'),
  ).toHaveText('Assignee · Bogdan Ionescu');
  // Same words: a search, as issue rows with its words strong, and Link as
  // duplicate only on the row under the pointer.
  const block = page.getByTestId('triage-suggestions');
  const hit = block.locator(
    '[data-testid="related-row"][data-issue-key="NW-311"]',
  );
  await expect(hit).toBeVisible();
  await expect(hit.locator('strong').first()).toBeVisible();
  const link = hit.getByTestId('related-row-link-as-duplicate');
  await page.mouse.move(0, 0);
  await expect(link).toBeHidden();
  await hit.hover();
  await expect(link).toBeVisible();
  // Nothing suggested, no block.
  await issueRow(page, 'NW-312').click();
  await expect(page.getByTestId('triage-suggestions')).toHaveCount(0);

  // Accept the epic: an epic holds it, so it leaves Triage.
  await issueRow(page, 'NW-310').click();
  await suggestion(page, 'epic')
    .getByTestId('triage-suggestion-accept')
    .click();
  await expect(issueRow(page, 'NW-310')).toHaveCount(0);
  // Undo: back, in no epic, the suggestion again.
  await undo(page, 'NW-310');
  await expect(issueRow(page, 'NW-310')).toBeVisible();
  await issueRow(page, 'NW-310').click();
  await expect(suggestion(page, 'epic')).toBeVisible();

  // Dismiss the assignee: gone, and it stays gone after a reload.
  await suggestion(page, 'assignee')
    .getByTestId('triage-suggestion-dismiss')
    .click();
  await expect(toast(page)).toContainText(
    'Dismissed Bogdan Ionescu for NW-310',
  );
  await expect(suggestion(page, 'assignee')).toHaveCount(0);
  await page.reload();
  await show(page, 'triage');
  await issueRow(page, 'NW-310').click();
  await expect(suggestion(page, 'epic')).toBeVisible();
  await expect(suggestion(page, 'assignee')).toHaveCount(0);
});

test('Accept All on two selected issues is one undo step', async ({
  page,
  folder,
}) => {
  await onTriage(page, folder, ['NW-310', 'NW-313', 'NW-312']);

  // Select two rows (a click, then ⌘-click), then ⌥Y: their epics and
  // assignees, together.
  await issueRow(page, 'NW-310').click();
  await issueRow(page, 'NW-313').click({ modifiers: ['ControlOrMeta'] });
  await press(page, 'Alt+Y');
  await expect(toast(page)).toContainText('Accepted suggestions for 2 issues');
  await expect(issueRow(page, 'NW-310')).toHaveCount(0);
  await expect(issueRow(page, 'NW-313')).toHaveCount(0);
  await expect(issueRow(page, 'NW-312')).toBeVisible();

  // One ⌘Z brings both back.
  await undo(page, 'Accept suggestions for 2 issues');
  await expect(issueRow(page, 'NW-310')).toBeVisible();
  await expect(issueRow(page, 'NW-313')).toBeVisible();
});

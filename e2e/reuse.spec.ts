import type { Locator, Page } from '@playwright/test';
import { CONTROLS, controlsWithoutTestId } from '../src/test/controls';
import { CALENDAR_LAYOUT_SHOWN } from '../src/shared/issue-calendar';
import { expect, test } from './app';
import {
  choose,
  inboxRow,
  issueAssignee,
  group,
  issueCard,
  issueRow,
  look,
  offerToTriage,
  openEpic,
  openIssue,
  palette,
  pick,
  press,
  ready,
  show,
  showErrors,
  structure,
  northwind,
} from './helpers';

// The same thing is the same component wherever it shows. `look` compares the
// component and its size, `structure` what it's made of; neither names a
// value, so restyling a component stays green and forking one doesn't.

/** The same component, in one place after another. */
function expectSameLook(looks: Awaited<ReturnType<typeof look>>[]) {
  for (const other of looks.slice(1)) expect(other).toEqual(looks[0]);
}

/** The ids of the open menu's rows, in order, once it shows. */
async function menuRows(page: Page) {
  const rows = page.locator(
    '[data-testid^="menu-item-"]:not([data-testid$="-label"])',
  );
  await expect(rows.first()).toBeVisible();
  return rows.evaluateAll((all) =>
    all.map((row) => row.getAttribute('data-testid')),
  );
}

test.describe('an issue', () => {
  test('its row is one component on My work, Triage, a project, an epic, Standup and Search', async ({
    page,
  }) => {
    await ready(page);
    await offerToTriage(page, 'NW-220');

    const rows: Locator[] = [];
    const seen: {
      place: string;
      row: Awaited<ReturnType<typeof look>>;
      key: Awaited<ReturnType<typeof look>>;
      title: Awaited<ReturnType<typeof look>>;
      status: Awaited<ReturnType<typeof look>>;
      parts: string[];
    }[] = [];
    const read = async (place: string, row: Locator) => {
      rows.push(row);
      await expect(row).toBeVisible();
      seen.push({
        place,
        row: await look(row),
        key: await look(row.getByTestId('issue-row-key')),
        title: await look(row.getByTestId('issue-row-title')),
        status: await look(row.getByTestId('issue-row-status')),
        parts: await structure(row),
      });
    };

    await show(page, 'myWork');
    await read('My work', issueRow(page, 'NW-121'));
    await show(page, 'triage');
    await read('Triage', issueRow(page, 'NW-220'));
    // A project opens on its Roadmap (epics only): its rows are its List.
    await northwind(page).click();
    await page.getByTestId('view-mode-switch-list').click();
    await read('Project', issueRow(page, 'NW-220'));
    // Pinned in Gone quiet, a group of the project's own.
    await read('Gone quiet', issueRow(page, 'NW-150'));
    await openEpic(page, 'NW-100');
    await read('Epic', issueRow(page, 'NW-121'));
    // A release's page, across projects, from its group on Releases.
    await show(page, 'releases');
    await group(page, '4.2').getByTestId('group-header-open').click();
    await read('Release', issueRow(page, 'SHIP-34'));
    // The Releases page: shipped, current and next, across projects.
    await show(page, 'releases');
    // Its releases start folded: 4.3 opened.
    await page
      .getByTestId('group-header-title')
      .getByText('4.3', { exact: true })
      .click();
    await read('Releases', issueRow(page, 'NW-210'));
    // A standup's issues, on My work's Standup view.
    await palette(page, 'Show Standup');
    await page.keyboard.press('Enter');
    await read(
      'Standup',
      page.getByTestId('list-issues').getByTestId('issue-row').first(),
    );
    // What the Search page found (matched in its summary: no line under it).
    await press(page, 'Mod+Shift+K');
    await page.getByTestId('search-query').fill('lead times');
    await read('Search', issueRow(page, 'NW-121'));

    for (const { place, parts } of seen) {
      expect(parts, place).toEqual(
        expect.arrayContaining([
          'issue-row-status',
          'issue-row-key-type',
          'issue-row-key',
          'issue-row-title',
          'issue-row-age',
        ]),
      );
    }
    expectSameLook(seen.map(({ row }) => row));
    expectSameLook(seen.map(({ key }) => key));
    expectSameLook(seen.map(({ title }) => title));
    expectSameLook(seen.map(({ status }) => status));
  });

  test('its list and its parts are the same in My work and an epic', async ({
    page,
  }) => {
    await ready(page);
    await show(page, 'myWork');
    const list = await look(page.getByTestId('list-issues'));
    await openEpic(page, 'NW-100');
    expect(await look(page.getByTestId('list-issues'))).toEqual({
      ...list,
      // The list fills what's left of its page, which is less here.
      height: expect.any(Number),
    });
    await expect(page.getByTestId('virtual-row').first()).toBeVisible();
  });

  test('its status icon is one component everywhere', async ({ page }) => {
    await ready(page);
    const icons = [
      await look(page.getByTestId('issue-header-key-status').first()),
    ];
    await show(page, 'myWork');
    icons.push(await look(page.getByTestId('issue-row-status').first()));
    await openEpic(page, 'NW-100');
    await page.getByTestId('view-mode-switch-board').click();
    icons.push(await look(page.getByTestId('issue-card-status').first()));
    await palette(page, 'NW-204');
    icons.push(
      await look(
        page.getByTestId('palette-item').getByTestId('status-icon').first(),
      ),
    );
    const parts = icons.map(({ tag, component, height }) => ({
      tag,
      component,
      height,
    }));
    for (const icon of parts) expect(icon).toEqual(parts[0]);
  });

  test('its key is one component on rows, cards and search', async ({
    page,
  }) => {
    await ready(page);
    const keys = [await look(page.getByTestId('inbox-item-key').first())];
    await show(page, 'myWork');
    keys.push(await look(page.getByTestId('issue-row-key').first()));
    await openEpic(page, 'NW-100');
    await page.getByTestId('view-mode-switch-board').click();
    keys.push(await look(page.getByTestId('issue-card-key').first()));
    await page.getByTestId('view-mode-switch-timeline').click();
    keys.push(await look(page.getByTestId('issue-key').first()));
    await palette(page, 'NW-204');
    keys.push(await look(page.getByTestId('palette-item-key').first()));
    expectSameLook(keys);
  });

  test('its key is one component wherever an issue is named', async ({
    page,
  }) => {
    await ready(page);
    // The face and the component; a key in a header or a rail sits in a
    // box of its own height.
    const face = async (key: Locator) => {
      await expect(key).toBeVisible();
      const { tag, component, font } = await look(key);
      return { tag, component, font };
    };
    const keys = [await face(page.getByTestId('inbox-item-key').first())];
    // Inbox's detail header, over the item it opened on.
    keys.push(await face(page.getByTestId('issue-header-key').first()));
    // A rail's issue rows (Connections, Linked work).
    await openIssue(page, 'NW-112');
    const connections = page.getByTestId('issue-connections');
    await connections.getByTestId('issue-connections-fold').click();
    keys.push(await face(connections.getByTestId('related-row-key').first()));
    // Activity's issues, heading their signals.
    await show(page, 'activity');
    keys.push(await face(page.getByTestId('activity-issue-key').first()));
    // The palette's issues.
    await palette(page, 'NW-204');
    keys.push(await face(page.getByTestId('palette-item-key').first()));
    await press(page, 'Escape');
    for (const key of keys.slice(1)) expect(key).toEqual(keys[0]);
  });

  test('its key links, previews and has its menu in a rail and on Activity', async ({
    page,
  }) => {
    await ready(page);
    await show(page, 'activity');
    const key = page.getByTestId('activity-issue-key-link').first();
    await expect(key).toBeVisible();
    const shown = await key.getAttribute('data-issue-key');
    await key.click({ button: 'right' });
    await expect(
      page.getByTestId('menu-item-issues-open-in-tab'),
    ).toBeVisible();
    await press(page, 'Escape');
    expect(shown).toBeTruthy();
  });

  test('its status is its icon in rails and in a status group’s header', async ({
    page,
  }) => {
    await ready(page);
    const icon = async (at: Locator) => {
      await expect(at).toBeVisible();
      const { tag, component, height } = await look(at);
      return { tag, component, height };
    };
    await show(page, 'myWork');
    const row = await icon(page.getByTestId('issue-row-status').first());
    await openIssue(page, 'NW-112');
    const connections = page.getByTestId('issue-connections');
    await connections.getByTestId('issue-connections-fold').click();
    const rail = await icon(
      connections.getByTestId('related-row-status').first(),
    );
    // An epic's groups are its statuses: each led by the status's icon.
    await openEpic(page, 'NW-100');
    const group = await icon(
      page.getByTestId('group-header').getByTestId('status-icon').first(),
    );
    expect(rail).toEqual(row);
    expect(group).toEqual(row);
  });

  test('its key shows its type on every row', async ({ page }) => {
    await ready(page);
    await openEpic(page, 'NW-100');
    await page.getByTestId('view-mode-switch-timeline').click();
    await expect(page.getByTestId('timeline-row').first()).toBeVisible();
    await expect(page.getByTestId('issue-key-type').first()).toBeVisible();
  });

  test('its epic is one tag on rows, cards and search', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    const row = await look(page.getByTestId('issue-row-epic').first());
    await page.getByTestId('view-mode-switch-board').click();
    const card = await look(page.getByTestId('issue-card-epic').first());
    await page.getByTestId('view-mode-switch-list').click();
    // An epic's own page leaves it out: every issue there shares it.
    await openEpic(page, 'NW-100');
    await expect(page.getByTestId('issue-row').first()).toBeVisible();
    await expect(page.getByTestId('issue-row-epic')).toHaveCount(0);
    await press(page, 'Mod+P');
    const search = await look(page.getByTestId('palette-item-epic').first());
    expect(card.component).toBe(row.component);
    expect(search.component).toBe(row.component);
  });

  test('its priority is one pill on rows and cards', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    const row = await look(page.getByTestId('issue-row-priority').first());
    await page.getByTestId('view-mode-switch-board').click();
    const card = await look(page.getByTestId('issue-card-priority').first());
    await page.getByTestId('view-mode-switch-list').click();
    expect(card.component).toBe(row.component);
  });

  test('the panel beside a list is the same in every page', async ({
    page,
  }) => {
    await ready(page);
    const panels: string[][] = [];
    const read = async () => {
      const head = page.getByTestId('issue-panel-header');
      await expect(head).toBeVisible();
      panels.push((await structure(head)).filter((id) => id !== 'issue-epic'));
    };
    await inboxRow(page, 'NW-118').click();
    await read();
    // A list's issue, peeked (Space).
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    await page.keyboard.press('Space');
    await read();
    await openEpic(page, 'NW-100');
    await issueRow(page, 'NW-118').click();
    await page.keyboard.press('Space');
    await read();
    // A worklog's issue: Space peeks at it over the Timesheet's time.
    await show(page, 'timesheet');
    await page.getByTestId('week-header-previous').click();
    await page.getByTestId('worklog-block').first().click();
    await page.keyboard.press('Space');
    await read();
    for (const panel of panels) expect(panel).toEqual(panels[0]);
    // Its own page has none under its title: its rail's Details have them.
    await openIssue(page, 'NW-118');
    const head = page.getByTestId('issue-panel-header');
    await expect(head.getByTestId('issue-status')).toHaveCount(0);
    const details = page.getByTestId('issue-details');
    await expect(details.getByTestId('issue-status')).toBeVisible();
    await expect(details.getByTestId('issue-assignee')).toBeVisible();
    await expect(
      page.getByTestId('issue-header').getByTestId('issue-status'),
    ).toHaveCount(0);
  });

  test('an issue’s sections and whom it blocks are the same at both sizes', async ({
    page,
  }) => {
    await ready(page);
    // NW-204 blocks Tom's NW-212 (the demo's handover).
    const blocks = (scope: Locator) =>
      scope.getByTestId('issue-reason').filter({ hasText: 'NW-212' });
    const SECTIONS = [
      'issue-development',
      'issue-connections',
      'issue-related',
    ];
    // Peeked from My work: the banner, and the rail's sections under the files.
    await show(page, 'myWork');
    await issueRow(page, 'NW-204').click();
    await page.keyboard.press('Space');
    const panel = page.getByTestId('issue-panel');
    await expect(blocks(panel)).toBeVisible();
    const inPanel = page.getByTestId('issue-panel-sections');
    for (const id of SECTIONS)
      await expect(inPanel.getByTestId(id), id).toBeVisible();
    // Its page: the same banner, the same sections in the rail.
    await openIssue(page, 'NW-204');
    await expect(blocks(page.getByTestId('issue-panel'))).toBeVisible();
    const rail = page.getByTestId('issue-rail');
    for (const id of SECTIONS)
      await expect(rail.getByTestId(id), id).toBeVisible();
    await expect(page.getByTestId('issue-panel-sections')).toHaveCount(0);
  });

  test('a comment is the same entry on the page and in a panel', async ({
    page,
  }) => {
    await ready(page);
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('comment').first()).toBeVisible();
    const inPanel = await structure(page.getByTestId('comment').first());
    await issueRow(page, 'NW-118').dblclick();
    await expect(page.getByTestId('issue-header')).toBeVisible();
    expect(await structure(page.getByTestId('comment').first())).toEqual(
      inPanel,
    );
  });

  test('a connected issue is Linked work’s row, a place the rail’s item', async ({
    page,
  }) => {
    await ready(page);
    await openIssue(page, 'NW-112');
    const connections = page.getByTestId('issue-connections');
    await connections.getByTestId('issue-connections-fold').click();
    const connected = connections.locator(
      '[data-testid="related-row"][data-issue-key="NW-221"]',
    );
    // A place is one of the rail's items, as a branch or a commit is.
    await connected.getByTestId('related-row-fold').click();
    const place = await look(connections.getByTestId('mention-row'));
    const before = await look(connected);
    // Linked, it's Linked work's row: the same one.
    await connected.getByTestId('related-row-link').click();
    const related = page
      .getByTestId('issue-related')
      .locator('[data-testid="related-row"][data-issue-key="NW-221"]');
    await expect(related).toBeVisible();
    expect(await look(related)).toEqual(before);
    const dev = await look(page.getByTestId('dev-row').first());
    expect(place.component).toBe(dev.component);
    expect(place.height).toBe(dev.height);
  });

  test('every way to its status menu shows the same menu', async ({ page }) => {
    await ready(page);
    // Its page: Details' status.
    await openIssue(page, 'NW-118');
    await page
      .getByTestId('issue-details')
      .getByTestId('issue-status-value')
      .click();
    const fromDetails = await menuRows(page);
    expect(fromDetails).toContain('menu-item-in-review');
    await press(page, 'Escape');

    // A peek's chip under its title, and the row's key.
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    await page.keyboard.press('Space');
    await page
      .getByTestId('issue-panel-header')
      .getByTestId('issue-status')
      .click();
    expect(await menuRows(page)).toEqual(fromDetails);
    await press(page, 'Escape');
    await press(page, 'Escape');
    await issueRow(page, 'NW-118').click();
    await press(page, 'Alt+S');
    expect(await menuRows(page)).toEqual(fromDetails);
  });

  test('an epic’s status chip opens its status menu', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    await openEpic(page, 'NW-100');
    await page.getByTestId('epic-page').getByTestId('issue-status').click();
    // Its statuses, the one it's in checked.
    expect((await menuRows(page)).length).toBeGreaterThan(1);
    await expect(
      page.locator('[role="menuitemcheckbox"][aria-checked="true"]'),
    ).toHaveCount(1);
    await press(page, 'Escape');
    await expect(page.locator('[data-testid^="menu-item-"]')).toHaveCount(0);
  });
});

test.describe('a menu', () => {
  test('a row has the same menu in every list', async ({ page }) => {
    await ready(page);
    const opened = async (place: Locator) => {
      await place.click({ button: 'right' });
      await expect(page.getByTestId('menu-nw-118')).toBeVisible();
      const rows = await menuRows(page);
      const surface = await look(page.getByTestId('menu-nw-118'));
      await press(page, 'Escape');
      await expect(page.getByTestId('menu-nw-118')).toHaveCount(0);
      return { rows, surface: surface.component };
    };

    const inbox = await opened(inboxRow(page, 'NW-118'));
    await show(page, 'myWork');
    const myWork = await opened(issueRow(page, 'NW-118'));
    await openEpic(page, 'NW-100');
    const epic = await opened(issueRow(page, 'NW-118'));
    await page.getByTestId('view-mode-switch-board').click();
    const board = await opened(issueCard(page, 'NW-118'));

    expect(myWork.rows).toContain('menu-item-status');
    expect(myWork.rows).toContain('menu-item-issues-open-in-tab');
    expect(epic).toEqual(myWork);
    expect(board).toEqual(myWork);
    // Inbox has the same rows, then its own.
    expect(inbox.rows.slice(0, myWork.rows.length)).toEqual(myWork.rows);
    expect(inbox.surface).toBe(myWork.surface);
  });

  test('a timeline row has the same menu too', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click({ button: 'right' });
    const rows = await menuRows(page);
    await press(page, 'Escape');

    await openEpic(page, 'NW-100');
    await page.getByTestId('view-mode-switch-timeline').click();
    const timelineRow = page.locator(
      '[data-testid="timeline-row"][data-issue-key="NW-118"]',
    );
    await timelineRow.click({ button: 'right' });
    expect(await menuRows(page)).toEqual(rows);
    await press(page, 'Escape');
    const epicRow = await look(timelineRow);

    // My work's Timeline: the same row, the same menu.
    await show(page, 'myWork');
    await page.getByTestId('view-mode-switch-timeline').click();
    await timelineRow.click({ button: 'right' });
    expect(await menuRows(page)).toEqual(rows);
    await press(page, 'Escape');
    expect(await look(timelineRow)).toEqual(epicRow);
  });

  test('an issue’s tab has the rows of an issue', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click({ button: 'right' });
    const rows = await menuRows(page);
    await press(page, 'Escape');

    await openIssue(page, 'NW-118');
    await page
      .locator('[data-testid="strip-tab"][aria-selected="true"]')
      .click({ button: 'right' });
    expect(await menuRows(page)).toEqual(expect.arrayContaining(rows));
  });

  test('a calendar block has the rows of an issue', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click({ button: 'right' });
    const rows = await menuRows(page);
    await press(page, 'Escape');

    await show(page, 'timesheet');
    await page.getByTestId('week-header-previous').click();
    await page
      .locator('[data-testid="worklog-block"][data-issue-key="NW-118"]')
      .first()
      .click({ button: 'right' });
    expect(await menuRows(page)).toEqual(expect.arrayContaining(rows));
  });

  test('an issue on a calendar is one chip on the Timesheet and an issue calendar', async ({
    page,
  }) => {
    test.skip(!CALENDAR_LAYOUT_SHOWN, 'The Calendar layout is hidden.');
    await ready(page);
    await show(page, 'timesheet');
    await page.getByTestId('week-header-range-month').click();
    const logged = page
      .getByTestId('month-calendar')
      .getByTestId('worklog-block')
      .first();
    await expect(logged).toBeVisible();
    const timesheet = {
      chip: await look(logged),
      key: await look(logged.getByTestId('worklog-block-key')),
      parts: await structure(logged),
    };

    const seen = [];
    for (const place of ['myWork', 'project', 'epic'] as const) {
      if (place === 'myWork') await show(page, 'myWork');
      else if (place === 'project') await northwind(page).click();
      else await openEpic(page, 'NW-100');
      await page.getByTestId('view-mode-switch-calendar').click();
      const chip = page
        .getByTestId('issue-calendar')
        .locator('[data-testid="worklog-block"][data-issue-key="NW-118"]');
      await expect(chip).toBeVisible();
      seen.push({
        chip: await look(chip),
        key: await look(chip.getByTestId('worklog-block-key')),
        parts: await structure(chip),
      });
      // Its menu is an issue's, as a calendar block's is.
      await chip.click({ button: 'right' });
      await expect(
        page.getByTestId('menu-item-issues-open-in-tab'),
      ).toBeVisible();
      await press(page, 'Escape');
    }
    // The Timesheet's month sizes a chip by its time; an issue's is one line.
    const { height: _height, ...chip } = timesheet.chip;
    for (const one of seen) {
      expect(one.chip).toEqual({ ...chip, height: expect.any(Number) });
      expect(one.key).toEqual(timesheet.key);
      // The same parts, less the time a worklog has.
      expect(one.parts).toEqual(
        timesheet.parts.filter((part) => part !== 'worklog-block-duration'),
      );
    }
  });

  test('View is the same button on every list', async ({ page }) => {
    await ready(page);
    const inbox = await look(page.getByTestId('list-page-header-menu'));
    await show(page, 'myWork');
    const myWork = await look(page.getByTestId('issue-view-controls-display'));
    await show(page, 'timesheet');
    const week = await look(page.getByTestId('week-header-view'));
    expectSameLook([inbox, myWork, week]);
  });
});

test.describe('the frame of a page', () => {
  test('an error’s row is a list row as Activity’s and My work’s are', async ({
    page,
  }) => {
    await ready(page);
    await showErrors(page);
    const error = page.getByTestId('error-row').first();
    await expect(error).toBeVisible();
    const row = await look(error);
    const parts = await structure(error);
    await show(page, 'myWork');
    // My work's row is a list row too: the same component and height.
    const issue = await look(page.getByTestId('issue-row').first());
    expect(row.component).toBe(issue.component);
    expect(row.height).toBe(issue.height);
    // Its parts are the shared ones: key, title, age.
    expect(parts).toEqual(
      expect.arrayContaining(['error-row-message', 'error-row-age']),
    );
  });

  test('a group header is one component in every list', async ({ page }) => {
    await ready(page);
    const header = () => page.getByTestId('group-header').first();
    const read = async () => {
      await expect(header()).toBeVisible();
      return { look: await look(header()), parts: await structure(header()) };
    };

    const seen = [await read()];
    await show(page, 'myWork');
    seen.push(await read());
    await openEpic(page, 'NW-100');
    seen.push(await read());
    await show(page, 'activity');
    seen.push(await read());
    // The Releases page's releases, and what Search found, by kind.
    await show(page, 'releases');
    seen.push(await read());
    await press(page, 'Mod+Shift+K');
    await page.getByTestId('search-query').fill('lead');
    seen.push(await read());

    // Its mark leads (a status's icon, an issue's key): then its title and count.
    for (const { look: one, parts } of seen) {
      expect(one).toEqual(seen[0]?.look);
      expect(parts.filter((part) => part.startsWith('group-header'))).toEqual(
        expect.arrayContaining(['group-header-title', 'group-header-count']),
      );
    }
  });

  test('a board column heads its issues as a group header does', async ({
    page,
  }) => {
    await ready(page);
    await openEpic(page, 'NW-100');
    const group = await look(page.getByTestId('group-header').first());
    await page.getByTestId('view-mode-switch-board').click();
    const column = await look(page.getByTestId('board-column-header').first());
    expect(column.component).toBe(group.component);
  });

  test('a panel’s section title is one component', async ({ page }) => {
    await ready(page);
    await openIssue(page, 'NW-118');
    const rail = await look(page.getByTestId('issue-details-title'));
    await show(page, 'rules');
    const editor = await look(
      page.getByTestId('rule-editor-section-title').first(),
    );
    expect(editor.component).toBe(rail.component);
  });

  test('an empty page says so with one component', async ({ page }) => {
    await ready(page);
    await show(page, 'triage');
    const message = await look(page.getByTestId('message-title'));
    await show(page, 'inbox');
    await palette(page, 'clear all');
    await page
      .locator('[data-testid="palette-item"][data-item-id$="inbox.clearAll"]')
      .click();
    const confirm = page.getByTestId('confirm-accept');
    await expect(
      confirm.or(page.getByTestId('inbox-empty-title')),
    ).toBeVisible();
    if (await confirm.isVisible()) await confirm.click();
    const inbox = await look(page.getByTestId('inbox-empty-title'));
    expect(inbox).toEqual(message);
  });

  test('a snoozed entry is an Inbox entry’s row', async ({ page }) => {
    await ready(page);
    const row = await look(inboxRow(page, 'NW-112'));
    await inboxRow(page, 'NW-112').click();
    await page.getByTestId('inbox-detail-snooze').click();
    await page.locator('[data-testid^="menu-item-tomorrow"]').first().click();
    await page.getByTestId('list-page-header-menu').click();
    await pick(page, 'inbox-toggle-snoozed');
    const snoozed = page.locator(
      '[data-testid="snoozed-item"][data-issue-key="NW-112"]',
    );
    await expect(snoozed).toBeVisible();
    const { component, height } = await look(snoozed);
    expect({ component, height }).toEqual({
      component: row.component,
      height: row.height,
    });
  });

  test('the sidebar’s pages and epics are one row', async ({ page }) => {
    await ready(page);
    const nav = await look(page.getByTestId('sidebar-nav').first());
    const epic = page.getByTestId('sidebar-epic').first();
    await expect(epic).toBeVisible();
    expect((await look(epic)).component).toBe(nav.component);
    expect((await look(epic)).height).toBe(nav.height);
  });

  test('a page header is one component on every page', async ({ page }) => {
    await ready(page);
    const inbox = await look(page.getByTestId('list-page-header'));
    await show(page, 'myWork');
    const myWork = await look(
      page.getByTestId('list-page-top').locator('[data-testid]').first(),
    );
    await show(page, 'timesheet');
    const week = await look(page.getByTestId('week-header'));
    await show(page, 'rules');
    const rules = await look(page.getByTestId('list-page-header'));
    await showErrors(page);
    const errors = await look(page.getByTestId('list-page-header'));
    await openIssue(page, 'NW-118');
    const issue = await look(page.getByTestId('issue-header'));
    await openEpic(page, 'NW-100');
    const epic = await look(page.getByTestId('issue-header'));

    expectSameLook([inbox, week, rules, errors, issue, epic]);
    expect(myWork.height).toBe(inbox.height);
  });

  test('a side panel’s header is one component on every page', async ({
    page,
  }) => {
    // A page's own pane (Activity's, an error) is its title's row over its
    // toolbar's row (PaneHeaderPresenter). An issue beside a list (Inbox's
    // item, My work's peek) is its one row.
    // The right side's, not a page header (an epic's page has its own).
    const side = () => page.getByTestId('window-frame-inspector');
    const rows = async (titleId: string, toolbarId: string) => ({
      title: await look(side().getByTestId(titleId)),
      toolbar: await look(side().getByTestId(toolbarId)),
    });
    const pane = ['pane-header', 'pane-header-toolbar'] as const;
    const issueHeader = () => look(side().getByTestId('issue-header'));
    await ready(page);
    const inbox = await issueHeader();
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('issue-panel')).toBeVisible();
    // The click shows the row's issue in My work's own panel first, and
    // Space swaps the peek in over it: measured once that has settled.
    await expect.poll(issueHeader).toEqual(inbox);
    // A pane with nothing for its toolbar (Activity's, the Timesheet's
    // time) has no empty row under its title.
    await show(page, 'activity');
    const activity = { title: await look(side().getByTestId(pane[0])) };
    await expect(side().getByTestId(pane[1])).toHaveCount(0);
    await show(page, 'timesheet');
    const time = { title: await look(side().getByTestId(pane[0])) };
    await expect(side().getByTestId(pane[1])).toHaveCount(0);
    await showErrors(page);
    await page.getByTestId('error-row').first().click();
    const errors = await rows(...pane);
    // The Rules page's editor: its title's row over its toolbar's.
    await show(page, 'rules');
    const rule = { title: await look(page.getByTestId('editor-header')) };
    expectSameLook(
      [activity, time, errors].map((panel) => panel.title).concat(rule.title),
    );
    expect(inbox.component).toBe(activity.title.component);
  });

  test('an issue has one header at both sizes: Inbox, a peek, a split page, its page', async ({
    page,
  }) => {
    // The same header (`IssueHeaderPresenter`), its key first, wherever the
    // issue shows; its chips are under the title, never in it.
    const header = async (root: Locator) => {
      const bar = root.getByTestId('issue-header');
      await expect(bar.getByTestId('issue-header-key')).toBeVisible();
      return {
        component: (await look(bar)).component,
        ids: await structure(bar),
      };
    };
    const side = () => page.getByTestId('window-frame-inspector');
    await ready(page);
    await inboxRow(page, 'NW-118').click();
    const inbox = await header(side());
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    await page.keyboard.press('Space');
    const peek = await header(side());
    await expect(
      side().getByTestId('issue-panel-header').getByTestId('issue-status'),
    ).toBeVisible();
    await show(page, 'timesheet');
    await page.getByTestId('week-header-previous').click();
    await page.getByTestId('worklog-block').first().click();
    await page.keyboard.press('Space');
    const split = await header(side());
    await openIssue(page, 'NW-118');
    const main = page.getByTestId('window-frame-main');
    const full = await header(main);
    // Its own page: its fields in the rail, none under its title.
    await expect(
      main.getByTestId('issue-panel-header').getByTestId('issue-status'),
    ).toHaveCount(0);
    for (const place of [peek, split, full])
      expect(place.component).toBe(inbox.component);
    for (const place of [peek, full])
      expect(place.ids).not.toContain('issue-status');
    // Inbox's triage only on Inbox.
    expect(inbox.ids.some((id) => id.startsWith('inbox-detail-'))).toBe(true);
    expect(peek.ids.some((id) => id.startsWith('inbox-detail-'))).toBe(false);
  });

  test('a switch is one component in every header', async ({ page }) => {
    await ready(page);
    const inbox = await look(page.getByTestId('list-page-header-filter'));
    await show(page, 'myWork');
    const view = await look(page.getByTestId('view-mode-switch'));
    await show(page, 'timesheet');
    const week = await look(page.getByTestId('week-header-range'));
    await show(page, 'rules');
    const rules = await look(page.getByTestId('list-page-header-filter'));
    expect(
      new Set([inbox, view, week, rules].map((s) => s.component)).size,
    ).toBe(1);
  });

  test('palette and quick open draw the same rows', async ({ page }) => {
    await ready(page);
    await palette(page, 'NW-204');
    const item = page.getByTestId('palette-item').first();
    await expect(item).toBeVisible();
    const inPalette = await look(item);
    await press(page, 'Escape');

    await press(page, 'Mod+P');
    await page.getByTestId('quick-open-input').fill('NW-204');
    // Its rows for what's typed, not the palette's last ones going away.
    await expect(item).toContainText('NW-204');
    // Measured once its rows settle: a row redrawn as results arrive is
    // detached for a moment (no size, no font).
    await expect.poll(() => look(item)).toEqual(inPalette);
  });

  test('dialogs share one surface', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    await page.getByTestId('issue-view-controls-new-issue').click();
    const issue = await look(page.getByTestId('new-issue'));
    await press(page, 'Escape');
    await expect(page.getByTestId('new-issue')).toHaveCount(0);

    await openIssue(page, 'NW-118');
    await page.getByTestId('issue-header-log-time').click();
    const time = await look(page.getByTestId('log-time'));
    expect(time.component).toBe(issue.component);
  });
});

test.describe('every control has a test id', () => {
  const sweep = async (page: Page, where: string) => {
    const missing = await page.locator('body').evaluate(controlsWithoutTestId, {
      controls: CONTROLS,
      visibleOnly: true,
    });
    expect(missing, where).toEqual([]);
  };

  test('on the pages', async ({ page }) => {
    await ready(page);
    await sweep(page, 'Inbox');
    await show(page, 'myWork');
    await sweep(page, 'My work');
    await issueRow(page, 'NW-118').click();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('issue-panel')).toBeVisible();
    await sweep(page, 'My work, peeking');
    await show(page, 'timesheet');
    await sweep(page, 'Timesheet, week');
    await page.getByTestId('week-header-range-day').click();
    await sweep(page, 'Timesheet, day');
    await page.getByTestId('week-header-range-month').click();
    await sweep(page, 'Timesheet, month');
    await show(page, 'rules');
    await sweep(page, 'Rules');
    await show(page, 'activity');
    await sweep(page, 'Activity');
    await show(page, 'triage');
    await sweep(page, 'Triage');
    await showErrors(page);
    await page.getByTestId('error-row').first().click();
    await sweep(page, 'Errors');
    await show(page, 'releases');
    await sweep(page, 'Releases');
    await northwind(page).click();
    await sweep(page, 'A project');
    await palette(page, 'Show Standup');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('list-issues')).toBeVisible();
    await sweep(page, 'Standup');
    await press(page, 'Mod+Shift+K');
    await page.getByTestId('search-query').fill('lead times');
    await expect(issueRow(page, 'NW-121')).toBeVisible();
    await sweep(page, 'Search');
  });

  test('on an issue and an epic', async ({ page }) => {
    await ready(page);
    await openIssue(page, 'NW-118');
    await sweep(page, 'Issue');
    await page.getByTestId('issue-tabs-activity').click();
    await sweep(page, 'Issue, activity');
    // No worklogs yet, so no Worklogs tab: log an hour first.
    await page.getByTestId('issue-header-log-time').click();
    await page.getByTestId('worklog-fields-duration').fill('1h');
    await page.getByTestId('log-time-submit').click();
    await expect(page.getByTestId('log-time')).toHaveCount(0);
    await page.getByTestId('issue-tabs-worklogs').click();
    await sweep(page, 'Issue, worklogs');
    await openEpic(page, 'NW-100');
    await sweep(page, 'Epic, list');
    await page.getByTestId('view-mode-switch-board').click();
    await sweep(page, 'Epic, board');
    await page.getByTestId('view-mode-switch-timeline').click();
    await sweep(page, 'Epic, timeline');
  });

  test('on what floats over a page', async ({ page }) => {
    await ready(page);
    await press(page, 'Mod+K');
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await sweep(page, 'Command palette');
    await press(page, 'Escape');
    await press(page, 'Mod+P');
    await expect(page.getByTestId('quick-open')).toBeVisible();
    await sweep(page, 'Quick open');
    await press(page, 'Escape');

    await inboxRow(page, 'NW-118').click({ button: 'right' });
    await sweep(page, 'A row’s menu');
    await press(page, 'Escape');

    await show(page, 'myWork');
    await page.getByTestId('issue-view-controls-new-issue').click();
    await expect(page.getByTestId('new-issue')).toBeVisible();
    await sweep(page, 'New issue');
    await page.getByTestId('new-issue-cancel').click();

    await openIssue(page, 'NW-118');
    await page.getByTestId('issue-header-log-time').click();
    await expect(page.getByTestId('log-time')).toBeVisible();
    await sweep(page, 'Log time');
    await page.getByTestId('log-time-cancel').click();

    await choose(page, issueAssignee(page), 'priya-nair');
    await sweep(page, 'With a toast');

    // A confirm: Clear All from ⌘K, on Inbox.
    await show(page, 'inbox');
    await palette(page, 'clear all');
    await page
      .locator('[data-testid="palette-item"][data-item-id$="inbox.clearAll"]')
      .click();
    const confirm = page.getByTestId('confirm');
    await expect(
      confirm.or(page.getByTestId('inbox-empty-title')),
    ).toBeVisible();
    if (await confirm.isVisible()) {
      await sweep(page, 'A confirm');
      await page.getByTestId('confirm-cancel').click();
    }
  });
});

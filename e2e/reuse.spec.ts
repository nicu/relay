import type { Locator, Page } from '@playwright/test';
import { CONTROLS, controlsWithoutTestId } from '../src/test/controls';
import { expect, test } from './app';
import {
  assistantOn,
  choose,
  inboxRow,
  issueAssignee,
  issueCard,
  issueRow,
  look,
  offerToTriage,
  openEpic,
  openIssue,
  palette,
  press,
  ready,
  show,
  showErrors,
  structure,
} from './helpers';

// The same thing is the same component wherever it shows. `look` compares the
// component and its size, `structure` what it's made of; neither names a
// value, so restyling a component stays green and forking one doesn't.

/** The same component, in one place after another. */
function expectSameLook(looks: Awaited<ReturnType<typeof look>>[]) {
  for (const other of looks.slice(1)) expect(other).toEqual(looks[0]);
}

/** The ids of a menu's rows, in order, however it was opened. */
/** The open menu's rows, once it shows. */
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
  test('its row is one component on My work, Triage, a project and an epic', async ({
    page,
    folder,
  }) => {
    await ready(page);
    await offerToTriage(page, folder, 'NW-220');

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
    await page.getByTestId('sidebar-project').click();
    await page.getByTestId('view-mode-switch-list').click();
    await read('Project', issueRow(page, 'NW-220'));
    await openEpic(page, 'NW-100');
    await read('Epic', issueRow(page, 'NW-121'));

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
      await look(page.getByTestId('inbox-detail-status-icon').first()),
    ];
    // The sidebar draws its glyphs a step larger (--side-icon): the same
    // component, its own size.
    let sidebar: Awaited<ReturnType<typeof look>> | undefined;
    await show(page, 'myWork');
    icons.push(await look(page.getByTestId('issue-row-status').first()));
    await openIssue(page, 'NW-118');
    sidebar = await look(
      page.getByTestId('sidebar-issue').getByTestId('status-icon'),
    );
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
    expect({ tag: sidebar.tag, component: sidebar.component }).toEqual({
      tag: parts[0].tag,
      component: parts[0].component,
    });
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
    await openEpic(page, 'NW-100');
    await page.getByTestId('view-mode-switch-board').click();
    const card = await look(page.getByTestId('issue-card-epic').first());
    await press(page, 'Mod+P');
    const search = await look(page.getByTestId('palette-item-epic').first());
    expect(card.component).toBe(row.component);
    expect(search.component).toBe(row.component);
  });

  test('the panel beside a list is the same in every page', async ({
    page,
  }) => {
    await ready(page);
    const panels: string[][] = [];
    const read = async () => {
      const head = page.getByTestId('issue-panel-head');
      await expect(head).toBeVisible();
      panels.push((await structure(head)).filter((id) => id !== 'issue-epic'));
    };
    await inboxRow(page, 'NW-118').click();
    await read();
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    await read();
    await openEpic(page, 'NW-100');
    await issueRow(page, 'NW-118').click();
    await read();
    await show(page, 'timesheet');
    await page.getByTestId('week-header-previous').click();
    await page.getByTestId('worklog-block').first().click();
    await read();
    await openIssue(page, 'NW-118');
    await read();
    for (const panel of panels) expect(panel).toEqual(panels[0]);
  });

  test('a comment is the same entry on the page and in a panel', async ({
    page,
  }) => {
    await ready(page);
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    const inPanel = await structure(page.getByTestId('comment').first());
    await issueRow(page, 'NW-118').dblclick();
    await expect(page.getByTestId('issue-page-header')).toBeVisible();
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
    await openIssue(page, 'NW-118');

    await page
      .getByTestId('issue-panel-head')
      .getByTestId('issue-status')
      .click();
    const fromChip = await menuRows(page);
    expect(fromChip).toContain('menu-item-in-review');
    await press(page, 'Escape');

    await page.getByTestId('issue-details').getByTestId('issue-status').click();
    expect(await menuRows(page)).toEqual(fromChip);
    await press(page, 'Escape');

    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    await press(page, 'Alt+S');
    expect(await menuRows(page)).toEqual(fromChip);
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
    expect(myWork.rows).toContain('menu-item-open-in-tab');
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
    await page
      .locator('[data-testid="timeline-row"][data-issue-key="NW-118"]')
      .click({ button: 'right' });
    expect(await menuRows(page)).toEqual(rows);
  });

  test('a tab in the sidebar has the rows of an issue', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click({ button: 'right' });
    const rows = await menuRows(page);
    await press(page, 'Escape');

    await openIssue(page, 'NW-118');
    await page.getByTestId('sidebar-issue').click({ button: 'right' });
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
      else if (place === 'project')
        await page.getByTestId('sidebar-project').click();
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
      await expect(page.getByTestId('menu-item-open-in-tab')).toBeVisible();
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

  test('a calendar’s stepper and range are one control on every calendar', async ({
    page,
  }) => {
    await ready(page);
    await show(page, 'timesheet');
    const stepper = await look(page.getByTestId('week-header-today'));
    const range = await look(page.getByTestId('week-header-range'));
    await show(page, 'myWork');
    await page.getByTestId('view-mode-switch-calendar').click();
    expect(await look(page.getByTestId('week-header-today'))).toEqual(stepper);
    expect(await look(page.getByTestId('week-header-range'))).toEqual(range);
  });

  test('View is the same button on every list', async ({ page }) => {
    await ready(page);
    const inbox = await look(page.getByTestId('inbox-header-view'));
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

    const inbox = await read();
    await show(page, 'myWork');
    const myWork = await read();
    await openEpic(page, 'NW-100');
    const epic = await read();
    await show(page, 'activity');
    const activity = await read();

    expect(inbox.parts).toEqual(['group-header-title', 'group-header-count']);
    expect(myWork).toEqual(inbox);
    expect(epic).toEqual(inbox);
    expect(activity).toEqual(inbox);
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

  test('a page header is one component on every page', async ({ page }) => {
    await ready(page);
    const inbox = await look(page.getByTestId('inbox-header'));
    await show(page, 'myWork');
    const myWork = await look(
      page.getByTestId('issues-view-header').locator('[data-testid]').first(),
    );
    await show(page, 'timesheet');
    const week = await look(page.getByTestId('week-header'));
    await show(page, 'rules');
    const rules = await look(page.getByTestId('list-page-header'));
    await showErrors(page);
    const errors = await look(page.getByTestId('list-page-header'));
    await openIssue(page, 'NW-118');
    const issue = await look(page.getByTestId('issue-page-header'));
    await openEpic(page, 'NW-100');
    const epic = await look(page.getByTestId('issue-page-header'));

    expectSameLook([inbox, week, rules, errors, issue, epic]);
    expect(myWork.height).toBe(inbox.height);
  });

  test('a side panel’s header is one component on every page', async ({
    page,
  }) => {
    // Every side panel is its switch's row over its toolbar's row, the
    // switch drawn even with one pane (SidePanelSwitchContainer).
    const rows = async (switchId: string, toolbarId: string) => ({
      switch: await look(page.getByTestId(switchId)),
      toolbar: await look(page.getByTestId(toolbarId)),
    });
    const issue = ['inbox-detail-switch', 'inbox-detail-header'] as const;
    const switched = [
      'switched-panel-header',
      'switched-panel-header-toolbar',
    ] as const;
    await ready(page);
    const inbox = await rows(...issue);
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    const peek = await rows(...issue);
    await show(page, 'timesheet');
    const week = await rows(...switched);
    await show(page, 'activity');
    const activity = await rows(...switched);
    await showErrors(page);
    const errors = await rows(...switched);
    await openEpic(page, 'NW-100');
    const epic = await rows(...switched);
    // The Rules page's editor: its switch row (a toolbar only with ✦).
    await show(page, 'rules');
    const rule = await look(page.getByTestId('editor-header'));
    const panels = [inbox, peek, week, activity, errors, epic];
    expectSameLook([...panels.map((panel) => panel.switch), rule]);
    expectSameLook(panels.map((panel) => panel.toolbar));
  });

  test('✦ Ask the Assistant is one button in every side panel', async ({
    app,
    page,
  }) => {
    await ready(page);
    const ask = page.getByTestId('panel-assistant');
    await expect(ask).toHaveCount(0);
    await assistantOn(page, app);
    const looks: Awaited<ReturnType<typeof look>>[] = [];
    const read = async () => {
      await expect(ask).toHaveCount(1);
      looks.push(await look(ask));
    };
    await read();
    await show(page, 'myWork');
    await issueRow(page, 'NW-118').click();
    await read();
    await show(page, 'timesheet');
    await read();
    await show(page, 'activity');
    await read();
    await show(page, 'rules');
    await read();
    await openIssue(page, 'NW-118');
    await read();
    await openEpic(page, 'NW-100');
    await read();
    expectSameLook(looks);
  });

  test('key hints are one strip on every list', async ({ page }) => {
    await ready(page);
    const read = async () => {
      const strip = page.getByTestId('key-hints');
      await expect(strip).toBeVisible();
      return {
        strip: await look(strip),
        hint: await look(strip.getByTestId('key-hint').first()),
      };
    };
    const inbox = await read();
    await show(page, 'myWork');
    const myWork = await read();
    await openEpic(page, 'NW-100');
    const epic = await read();
    await page.getByTestId('view-mode-switch-board').click();
    const board = await read();
    expect(myWork).toEqual(inbox);
    expect(epic).toEqual(inbox);
    expect(board).toEqual(inbox);
  });

  test('every list of rows shows its key hints', async ({ app, page }) => {
    await ready(page);
    await show(page, 'rules');
    const rules = await look(page.getByTestId('key-hints'));
    await assistantOn(page, app);
    await expect(
      page.locator('[data-testid="sidebar-nav"][data-nav-id="recipes"]'),
    ).toBeVisible();
    await show(page, 'recipes');
    await expect(page.getByTestId('list-page-header-heading')).toHaveText(
      'Recipes',
    );
    const strip = page.getByTestId('key-hints');
    const recipes = await look(strip);
    expect(recipes).toEqual(rules);
    await showErrors(page);
    expect(await look(page.getByTestId('key-hints'))).toEqual(rules);
    await show(page, 'recipes');
    // Only the keys Recipes runs: no ticking rows, no browser page, no Space.
    const hints = await strip
      .getByTestId('key-hint')
      .evaluateAll((all) => all.map((hint) => hint.getAttribute('data-hint')));
    expect(hints).toEqual([
      'Move',
      'Open',
      'Duplicate',
      'Delete',
      'Commands',
      'Menu',
    ]);
  });

  test('a switch is one component in every header', async ({ page }) => {
    await ready(page);
    const inbox = await look(page.getByTestId('inbox-header-filter'));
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
    await expect(item).toBeVisible();
    expect(await look(item)).toEqual(inPalette);
  });

  test('dialogs share one surface', async ({ page }) => {
    await ready(page);
    await show(page, 'myWork');
    await page.getByTestId('issue-view-controls-new-issue').click();
    const issue = await look(page.getByTestId('new-issue'));
    await press(page, 'Escape');
    await expect(page.getByTestId('new-issue')).toHaveCount(0);

    await openIssue(page, 'NW-118');
    await page.getByTestId('issue-page-header-log-time').click();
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
  });

  test('on an issue and an epic', async ({ page }) => {
    await ready(page);
    await openIssue(page, 'NW-118');
    await sweep(page, 'Issue');
    await page.getByTestId('issue-tabs-activity').click();
    await sweep(page, 'Issue, activity');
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
    await page.getByTestId('issue-page-header-log-time').click();
    await expect(page.getByTestId('log-time')).toBeVisible();
    await sweep(page, 'Log time');
    await page.getByTestId('log-time-cancel').click();

    await choose(page, issueAssignee(page), 'priya-nair');
    await sweep(page, 'With a toast');
  });
});

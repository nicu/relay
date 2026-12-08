// Alex's keyboard day, part three (docs/plans/docs-tutorials.md ›
// Personas): Alex remembers a word, a person or a key, never where it was.
// ⌘P to an issue, operators, the Search page and its pills, comments by a
// person, a found comment opening at the comment, Search Jira, previews on
// hover and find in page. The clips of website/guide/search-tutorial.mdx,
// one test each (e2e/flows/search.spec.ts and palette.spec.ts have the same
// flows checked). The demo (src/main/demo/seed.ts): Tom asked on NW-204
// whether the ETA survives a change of carrier; NW-209's delay banner reads
// NW-204's ETA; Alex wired the CSV upload on NW-112; only Jira knows
// "tariff" (src/main/demo/remote.ts offline; here the fake Jira, given the
// same two issues by tariffIssuesInJira).

import type { Page } from '@playwright/test';
import { paragraph, type FakeJira } from '../fake-jira';
import {
  issueRow,
  openIssue,
  paletteIssue,
  ready,
  show,
  stripTab,
} from '../helpers';
import { expect, test } from './clips';

const hits = (page: Page, kind: string) =>
  page.locator(`[data-testid="search-hit"][data-kind="${kind}"]`);
const pill = (page: Page, id: string) =>
  page.locator(`[data-testid="search-pill"][data-pill-id="${id}"]`);

/**
 * NW-141 and NW-142, about tariffs: in Jira, stored nowhere in Relay, as the
 * offline demo's src/main/demo/remote.ts has them (the fake Jira knows only
 * what the demo stored). Priya's, so no sync of Alex's work brings them in,
 * nor Triage's unassigned.
 */
function tariffIssuesInJira(jira: FakeJira) {
  const { issues } = jira.state;
  const status = (key: string) => issues.get(key)!.fields.status;
  const like = issues.get('NW-124')!; // Priya's, as both are.
  const day = 86_400_000;
  const now = jira.state.now();
  const add = (
    index: number,
    key: string,
    summary: string,
    description: string,
    from: string,
    daysAgo: number,
  ) => {
    const fields = { ...like.fields };
    delete fields.parent;
    delete fields.resolutiondate;
    issues.set(key, {
      ...structuredClone(like),
      id: String(20000 + index),
      key,
      fields: {
        ...fields,
        summary,
        description: paragraph(description),
        status: status(from),
        fixVersions: [],
        labels: [],
        created: new Date(now - (daysAgo + 5) * day).toISOString(),
        updated: new Date(now - daysAgo * day).toISOString(),
      },
      comments: [],
      worklogs: [],
      attachments: [],
      histories: [],
      watching: false,
      development: null,
    });
  };
  add(
    0,
    'NW-141',
    'Tariff codes on EU customs declarations',
    'Every shipment leaving the EU warehouse carries its tariff codes, filled from the order lines.',
    'NW-221', // To Do
    12,
  );
  add(
    1,
    'NW-142',
    'Tariff tables per destination country',
    'Keep one tariff table per destination country.',
    'NW-124', // Done
    40,
  );
}

test('⌘P: go to an issue', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('search/go-to-issue', async () => {
    await clip.caption(
      'You remember an issue about supplier lead times, but not its number.',
    );
    await clip.caption(
      'Press ⌘P to open Go to issue, a quick finder for any issue.',
    );
    await clip.keys('Mod+P');
    await expect(page.getByTestId('quick-open')).toBeVisible();
    await clip.caption(
      'It lists the issues you opened recently first, then the rest of your work.',
      { flash: page.getByTestId('quick-open') },
    );
    await clip.caption(
      'A few words from the issue’s title are enough. Type “lead times”.',
    );
    await clip.type('lead times');
    await expect(paletteIssue(page, 'NW-121')).toBeVisible();
    await clip.spotlight(paletteIssue(page, 'NW-121'));
    await clip.caption(
      'NW-121, the Supplier lead times page, is the match. Press ↵ to open it.',
    );
    await clip.spotlight(null);
    await clip.keys('Enter');
    await expect(page.getByTestId('issue-header-key')).toHaveText('NW-121');
    await clip.beat();
    await clip.caption(
      'When you know an issue’s number, that works too: press ⌘P and type 204.',
    );
    await clip.keys('Mod+P');
    await clip.type('204');
    await expect(paletteIssue(page, 'NW-204')).toBeVisible();
    await clip.keys('Enter');
    await expect(page.getByTestId('issue-header-key')).toHaveText('NW-204');
    await clip.caption(
      'NW-204 is open. Any issue is a few keys away, by its words or its number.',
      { flash: page.getByTestId('issue-header-key') },
    );
  });
});

test('operators, and what names a key', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('search/operators', async () => {
    await clip.caption(
      'NW-204 shows each order’s estimated arrival, and that may change soon.',
    );
    await clip.caption('Which open issues depend on NW-204?');
    await clip.caption(
      'Press ⌘K for the command palette, which searches your issues as well.',
    );
    await clip.keys('Mod+K');
    await clip.caption(
      'Searches understand operators: short filters written as a word and a colon.',
    );
    await clip.caption(
      'Type is: and the palette suggests the values you can put after it.',
    );
    await clip.type('is:');
    await expect(page.getByTestId('palette-item').first()).toBeVisible();
    await clip.beat();
    await clip.type('open ');
    await clip.caption(
      'Next, mentioned: with an issue key finds the issues whose text names that key.',
      { flash: page.getByTestId('command-palette-input') },
    );
    await clip.type('mentioned:NW-204');
    await expect(paletteIssue(page, 'NW-209')).toBeVisible();
    await clip.spotlight(paletteIssue(page, 'NW-209'));
    await clip.caption(
      'NW-209, the delay banner, uses NW-204’s arrival estimate, so it depends on it.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'One search shows the open work that a change to NW-204 would touch.',
    );
  });
});

test('the Search page and its pills', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('search/page', async () => {
    await clip.caption(
      'You want everything about supplier lead times, not just the first match.',
    );
    await clip.caption(
      'Press ⇧⌘K to open the Search page, which lists every match.',
    );
    await clip.keys('Mod+Shift+K');
    await expect(page.getByTestId('search-query')).toBeFocused();
    await clip.type('lead times');
    await clip.keys('Enter');
    await expect(issueRow(page, 'NW-121')).toBeVisible();
    await clip.spotlight(page.getByTestId('search-kinds-issues'));
    await clip.caption(
      'Matches are grouped by kind, such as issues and comments, each with a count.',
      { flash: page.getByTestId('search-kinds') },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Pills narrow the results. The Summary pill keeps only issues with the words in their title.',
      { flash: pill(page, 'scope:summary'), label: 'Summary' },
    );
    await clip.click(pill(page, 'scope:summary'));
    await expect(pill(page, 'scope:summary')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(issueRow(page, 'NW-121')).toBeVisible();
    await clip.beat();
    await clip.caption(
      'Select NW-121, then press ⌘↵ to open it in a new tab.',
      { flash: issueRow(page, 'NW-121') },
    );
    await clip.click(issueRow(page, 'NW-121'));
    await clip.keys('Mod+Enter');
    await expect(page.getByTestId('tab-strip')).toContainText('NW-121');
    await clip.spotlight(stripTab(page, /NW-121/));
    await clip.caption(
      'NW-121 opens in a tab of its own, and your search stays in the tab it was in.',
    );
    await clip.spotlight(null);
    await clip.caption('Every match in one place, narrowed with a click.');
  });
});

test('comments by a person', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('search/by-person', async () => {
    await clip.caption(
      'Someone asked about changing carriers. Was it Tom, and on which issue?',
    );
    await clip.caption(
      'Press ⇧⌘K to open the Search page, which looks through issues and comments.',
    );
    await clip.keys('Mod+Shift+K');
    await expect(pill(page, 'person:by')).toBeVisible();
    await clip.caption(
      'The By pill keeps only comments written by one person. Click it first.',
      {
        flash: pill(page, 'person:by'),
        label: 'By',
      },
    );
    // With nothing typed, By asks who (words typed first would be the who).
    await clip.click(pill(page, 'person:by'));
    await clip.caption('Type “tom” and pick Tom Becker from the list.');
    await clip.type('tom');
    await expect(page.getByTestId('menu-item-tom-becker')).toBeVisible();
    await clip.click(page.getByTestId('menu-item-tom-becker'));
    await expect(pill(page, 'person:by')).toContainText('Tom Becker');
    await clip.caption('Now type “carrier” in the search field.', {
      flash: page.getByTestId('search-query'),
    });
    await clip.click(page.getByTestId('search-query'));
    await clip.type('carrier');
    const found = hits(page, 'comment').filter({ hasText: 'NW-204' });
    await expect(found.first()).toBeVisible();
    await clip.spotlight(found.first());
    await clip.caption(
      'Here’s Tom’s comment on NW-204, asking whether the arrival estimate survives a change of carrier.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'One word and one name, and the comment you wanted turns up in seconds.',
    );
  });
});

test('a found comment opens at the comment', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('search/found-comment', async () => {
    await clip.caption(
      'You wrote a comment about the price list upload. Which issue was it on?',
    );
    await clip.caption(
      'Open the Search page with ⇧⌘K and search for “price list”.',
    );
    await clip.keys('Mod+Shift+K');
    await clip.type('price list');
    await clip.keys('Enter');
    await clip.caption(
      'Click Comments to see only the matches in what people wrote.',
      { flash: page.getByTestId('search-kinds-comments') },
    );
    await clip.click(page.getByTestId('search-kinds-comments'));
    const hit = hits(page, 'comment')
      .filter({ hasText: 'NW-112' })
      .filter({ hasText: 'Wired the CSV upload' });
    await expect(hit).toBeVisible();
    await clip.spotlight(hit);
    await clip.caption(
      'There’s yours, on NW-112: “Wired the CSV upload to the new price list API.”',
    );
    await clip.spotlight(null);
    await clip.caption('Click the comment to select it.');
    await clip.click(hit);
    await clip.caption(
      'Press Space to open its issue in a panel beside the results.',
    );
    await clip.keys('Space');
    const comment = page
      .getByTestId('issue-panel')
      .getByTestId('comment')
      .filter({ hasText: 'Wired the CSV upload' });
    await expect(comment).toHaveAttribute('data-focused', 'true');
    await clip.spotlight(comment);
    await clip.caption(
      'The issue opens right at your comment, the words you searched for marked.',
    );
    await clip.caption(
      'The replies around it are there too, so you see the whole conversation.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'More than a single line: the whole comment, in its place.',
    );
  });
});

test('Search Jira for what isn’t here', async ({ page, clip, jira }) => {
  await ready(page);
  tariffIssuesInJira(jira);
  await show(page, 'myWork');
  await clip.record('search/jira', async () => {
    await clip.caption(
      'The customs team asks about tariff codes. Is there already an issue for that?',
    );
    await clip.caption('Open the Search page with ⇧⌘K and type “tariff”.');
    await clip.keys('Mod+Shift+K');
    await clip.type('tariff');
    const jira = page.getByTestId('search-jira');
    await expect(jira).toContainText('Search Jira for “tariff”');
    await clip.spotlight(jira);
    await clip.caption(
      'Relay searches the copy of your Jira issues it keeps on your computer.',
    );
    await clip.caption('Nothing in that copy mentions “tariff”.');
    await clip.spotlight(null);
    await clip.caption(
      'Search Jira asks Jira itself, for issues Relay hasn’t downloaded yet.',
      { flash: jira },
    );
    await clip.click(jira);
    await clip.keys('Enter');
    await expect(issueRow(page, 'NW-141')).toBeVisible();
    await expect(jira).toContainText('Found 2 in Jira');
    await clip.spotlight(issueRow(page, 'NW-141'));
    await clip.caption(
      'Jira has one: NW-141, Tariff codes on EU customs declarations.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Relay keeps that issue from now on, so next time it’s found even offline.',
    );
  });
});

test('rest on a key for its preview', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-209');
  await clip.record('search/preview', async () => {
    const link = page
      .getByTestId('linked-text-issue-link')
      .filter({ hasText: 'NW-204' })
      .first();
    await clip.caption(
      'You’re on NW-209, the delay banner, which relies on NW-204. How is NW-204 doing?',
      { flash: link },
    );
    await clip.caption(
      'Rest the pointer on NW-204’s key in the description, without clicking.',
    );
    await clip.point(link);
    const preview = page.getByTestId('issue-preview');
    await expect(preview).toBeVisible();
    await clip.spotlight(preview);
    await clip.caption(
      'A preview pops up with its status, fields, description and latest comment.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'See where a linked issue stands without leaving the one you’re on.',
    );
  });
});

test('find in page', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('search/find', async () => {
    await clip.caption(
      'Which of the issues in My work, your list of open issues, are about suppliers?',
    );
    await clip.caption(
      'Press ⌘F to find text on the page, as in a web browser.',
    );
    await clip.keys('Mod+F');
    await expect(page.getByTestId('find-input')).toBeFocused();
    await clip.type('supplier');
    await expect(page.getByTestId('find-count')).toHaveText(/^1 of \d+$/);
    await clip.spotlight(page.getByTestId('find-count'));
    await clip.caption(
      'Every “supplier” on the page is highlighted, and the counter says how many.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Press ↵ or ⌘G to jump to the next one, and ⇧↵ to go back.',
    );
    await clip.keys('Enter');
    await clip.keys('Mod+G');
    await expect(page.getByTestId('find-count')).toHaveText(/^3 of \d+$/);
    await clip.keys('Shift+Enter');
    await expect(page.getByTestId('find-count')).toHaveText(/^2 of \d+$/);
    await clip.caption('Every supplier issue found, without leaving My work.');
  });
});

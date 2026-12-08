// The Assistant (website/guide/assistant.mdx): a model of your choosing,
// asked about an issue beside it, drafting a comment that waits for Post,
// and the Assistant page with every chat. The model is the fake one
// (e2e/fake-model/), answering what this script queues, about the demo's
// NW-118 and its branch in the linked northwind repository.

import type { Page } from '@playwright/test';
import { fakeModel } from '../fake-model';
import { openIssue, palette, press, ready } from '../helpers';
import { expect, test as shots } from './shots';

const test = shots.extend(fakeModel);
// LM Studio's usual port, so Settings › Model shows the same endpoint each run.
test.use({ modelPort: 1234 });

const answers = (page: Page) => page.getByTestId('chat-answer');

/** Types into the chat's ask box, as the user would. */
async function ask(page: Page, words: string) {
  await page.getByTestId('chat-composer').locator('[contenteditable]').click();
  await page.keyboard.type(words);
}

/** Toasts go by themselves; the shots are of what stays. */
const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

test('ask about an issue, a draft to post, and the Assistant page', async ({
  page,
  model,
  shot,
}) => {
  await ready(page);
  // Words come as a local model writes them, not all at once.
  model.pace = { firstMs: 600, chunkMs: 20 };

  // Settings › Model: a local OpenAI-compatible server, tested.
  await palette(page, 'Model endpoint');
  await page.keyboard.press('Enter');
  const settings = page.getByTestId('settings-main');
  await settings.getByRole('button', { name: 'Test', exact: true }).click();
  await expect(settings.getByText('Connected')).toBeVisible();
  await shot('assistant/settings-model');
  await press(page, 'Escape');

  // An issue with its Assistant beside it: ⌘J.
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+J');
  await expect(page.getByTestId('chat-start')).toBeVisible();
  await toastsGone(page);
  await shot('assistant/issue-start');

  // A question: it reads the branch and searches the code, then answers.
  model.answer(
    { calls: [{ name: 'search', input: { pattern: 'currency' } }] },
    [
      'The branch `feature/NW-118-price-list-errors` covers two of the three error states:',
      '',
      '- **Unknown product codes** show inline next to their row.',
      '- **Bad currency codes** show inline, with the currencies the supplier can use.',
      '- **Missing columns** have no commit yet: nothing on the branch handles a file without a price column.',
      '',
      'Priya also asked you to check the unknown-product copy with design before Friday. Once missing columns are in and the copy is agreed, it can go to review.',
    ].join('\n'),
  );
  await ask(page, 'What’s left before this can go to review?');
  await press(page, 'Mod+Enter');
  await expect(answers(page).last()).toContainText('Missing columns');
  await expect(page.getByTestId('turn-calls-summary')).toBeVisible();
  await shot('assistant/issue-answer');

  // A skill from the box: / opens Skills, People and Issues; Release
  // notes drafts a comment.
  await ask(page, '/');
  await page.getByTestId('menu-item-skills').hover();
  await expect(page.getByTestId('menu-item-release-notes')).toBeVisible();
  await shot('assistant/slash-skills');
  model.answer(
    [
      '**Clearer price list errors for suppliers**',
      '',
      'When a price list has an unknown product code or a currency we don’t take, the supplier portal now shows it right next to the row, with what to fix. The rest of the list still goes in, and nobody has to wait for an email.',
    ].join('\n'),
  );
  await page.getByTestId('menu-item-release-notes').click();
  const draft = answers(page).last();
  await expect(draft).toContainText('Clearer price list errors');
  await expect(draft.getByTestId('chat-answer-primary')).toBeVisible();
  await shot('assistant/draft');

  // Post: only now does it reach Jira, as a comment, with undo.
  await draft.getByTestId('chat-answer-primary').click();
  await expect(page.getByTestId('chat-outcome').last()).toBeVisible();
  await toastsGone(page);
  await shot('assistant/posted');

  // A follow-up in the same chat: it remembers what was said.
  model.answer(
    'Priya Nair: she wrote the error states into the design and asked about the unknown-product copy, so she can check both at once. Tom Becker knows the price list API if missing columns need a second look.',
  );
  await ask(page, 'Who should review it?');
  await press(page, 'Mod+Enter');
  await expect(answers(page).last()).toContainText('Tom Becker');

  // The chat in the main area: the Assistant page, every chat in History.
  await press(page, 'Mod+Shift+A');
  await expect(page.getByTestId('assistant-page')).toBeVisible();
  await expect(answers(page).last()).toContainText('Tom Becker');
  await toastsGone(page);
  await shot('assistant/page');

  // A new chat about your work: a general skill reads Relay's data.
  await press(page, 'Mod+N');
  await expect(page.getByTestId('chat-start')).toBeVisible();
  await shot('assistant/new-chat');
  // A turn starts with a few toolsets: the week's activity is the
  // Timesheet's, loaded first, its tools offered from the next step.
  model.answer(
    { calls: [{ name: 'load_toolset', input: { name: 'timesheet' } }] },
    {
      calls: [
        { name: 'get_activity', input: { from: '2026-10-21' } },
        { name: 'list_issues', input: { view: 'assigned' } },
      ],
    },
    WEEKLY,
  );
  await page
    .locator('[data-testid="chat-starter"][data-skill-id="weekly-summary"]')
    .click();
  await expect(answers(page).last()).toContainText('Next week');
  await toastsGone(page);
  await shot('skills/weekly-summary');
  expect(model.pending).toBe(0);
});

const WEEKLY = [
  '**NW-100 Supplier portal**',
  '- NW-118 Price list error states: moved to In Progress; the unknown-product copy is updated.',
  '- NW-112 Supplier price list import: in review.',
  '',
  '**NW-200 Order tracking**',
  '- NW-204 Shipment ETA on the order page: carrier lookups retry with backoff, now in review.',
  '- NW-215 Crash on an order with no shipments: fixed and done.',
  '',
  '**Next week**',
  '- NW-220 Release checklist for 4.2: release notes and the staged rollout plan.',
].join('\n');

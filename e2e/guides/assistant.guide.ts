// The Assistant (website/guide/assistant.mdx): a model of your choosing,
// asked about an issue beside it, drafting a comment that waits for Post,
// and the Assistant page with every chat. The model is the fake one
// (e2e/fake-model/), answering what this script queues, about the demo's
// NW-118 and its branch in the linked storefront repository.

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
  await page
    .getByTestId('conversation-composer')
    .locator('[contenteditable]')
    .click();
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
  const settings = page.getByRole('dialog');
  await settings.getByRole('button', { name: 'Test', exact: true }).click();
  await expect(settings.getByText('Connected')).toBeVisible();
  await shot('assistant/settings-model');
  await press(page, 'Escape');

  // An issue with its Assistant beside it: ⌘J.
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+J');
  await expect(page.getByTestId('conversation-start')).toBeVisible();
  await toastsGone(page);
  await shot('assistant/issue-start');

  // A question: it reads the branch and searches the code, then answers.
  model.answer(
    { calls: [{ name: 'search', input: { pattern: '3-D Secure' } }] },
    [
      'The branch `feature/NW-118-payment-errors` covers two of the three error states:',
      '',
      '- **Card declined** shows inline under the card field.',
      '- **3-D Secure timeout** shows inline, with a Try again button.',
      '- **Network errors** have no commit yet: nothing on the branch handles a dropped connection.',
      '',
      'Priya also asked you to check the declined-card copy with design before Friday. Once the network error is in and the copy is agreed, it can go to review.',
    ].join('\n'),
  );
  await ask(page, 'What’s left before this can go to review?');
  await press(page, 'Mod+Enter');
  await expect(answers(page).last()).toContainText('Network errors');
  await expect(page.getByTestId('turn-calls-summary')).toBeVisible();
  await shot('assistant/issue-answer');

  // A recipe from the box: / lists them, Release notes drafts a comment.
  await ask(page, '/');
  await expect(page.getByTestId('menu-item-release-notes')).toBeVisible();
  await shot('assistant/slash-recipes');
  model.answer(
    [
      '**Clearer payment errors at checkout**',
      '',
      'When a card is declined or 3-D Secure verification times out, checkout now tells you right under the card field, with what to do next: try another card, or try the verification again. You stay on the payment step and keep everything you entered.',
    ].join('\n'),
  );
  await page.getByTestId('menu-item-release-notes').click();
  const draft = answers(page).last();
  await expect(draft).toContainText('Clearer payment errors');
  await expect(draft.getByTestId('chat-answer-primary')).toBeVisible();
  await shot('assistant/draft');

  // Post: only now does it reach Jira, as a comment, with undo.
  await draft.getByTestId('chat-answer-primary').click();
  await expect(page.getByTestId('conversation-outcome').last()).toBeVisible();
  await toastsGone(page);
  await shot('assistant/posted');

  // A follow-up in the same chat: it remembers what was said.
  model.answer(
    'Priya Nair: she wrote the error states into the design and asked about the declined-card copy, so she can check both at once. Tom Becker knows the payment API if the network error needs a second look.',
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

  // A new chat about your work: a general recipe reads Relay's data.
  await press(page, 'Mod+N');
  await expect(page.getByTestId('conversation-start')).toBeVisible();
  await shot('assistant/new-chat');
  model.answer(
    {
      calls: [
        { name: 'get_activity', input: { from: '2026-10-27' } },
        { name: 'list_issues', input: { view: 'assigned' } },
      ],
    },
    STANDUP,
  );
  await page
    .locator(
      '[data-testid="conversation-starter"][data-recipe-id="standup-notes"]',
    )
    .click();
  await expect(answers(page).last()).toContainText('Blockers');
  await toastsGone(page);
  await shot('recipes/standup-notes');
  expect(model.pending).toBe(0);
});

const STANDUP = [
  '**Yesterday**',
  '- NW-118 Payment step error states: started it, and updated the declined-card copy.',
  '- NW-204 Sync queue for offline orders: queued orders retry with backoff, capped at 5 minutes.',
  '- NW-215 Crash on resume with an empty cart: guarded the cart badge on resume.',
  '',
  '**Today**',
  '- NW-118: the network error state, then the declined-card copy with Priya.',
  '- NW-220 Release checklist for 4.2: release notes and the staged rollout plan.',
  '',
  '**Blockers**',
  '- None. NW-112 Address autocomplete on checkout waits in review.',
].join('\n');

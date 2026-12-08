// The Assistant on a model (docs/assistant.md): asked about an issue beside
// it, answering in the chat, and a skill's draft that reaches Jira only when
// the user posts it. The model is the fake one (e2e/fake-model/), answering
// what each test queues; the issue is the demo's NW-118.

import type { Page } from '@playwright/test';
import { API, expect, test as online } from '../fake-jira';
import { fakeModel } from '../fake-model';
import { openIssue, press, ready } from '../helpers';

const test = online.extend(fakeModel);

const answers = (page: Page) => page.getByTestId('chat-answer');

/** Types into the chat's ask box, as the user would. */
async function ask(page: Page, words: string) {
  await page.getByTestId('chat-composer').locator('[contenteditable]').click();
  await page.keyboard.type(words);
}

/** Everything the model was told in one request, as text. */
const said = (request: { messages: { content: unknown }[] }) =>
  request.messages.map((message) => JSON.stringify(message.content)).join(' ');

test('asks about the issue beside it and shows the answer', async ({
  page,
  model,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+J');
  await expect(page.getByTestId('chat-start')).toBeVisible();

  model.answer('Missing columns have no commit yet; the rest is done.');
  await ask(page, 'What’s left before this can go to review?');
  await press(page, 'Mod+Enter');

  await expect(answers(page).last()).toContainText('Missing columns');
  // The question went with the issue it's about (the warm-up isn't streamed).
  const asked = model.requests.filter((request) => request.stream).at(-1);
  expect(asked && said(asked)).toContain('What’s left before this can go');
  expect(asked && said(asked)).toContain('NW-118');
  expect(model.pending).toBe(0);

  // The chat its question made is still the issue's, not a general one.
  await expect(
    page.getByTestId('chat-composer').locator('[data-placeholder]'),
  ).toHaveAttribute('data-placeholder', 'Ask a follow-up…');

  // The chat its question made tags the issue: / still offers its skills.
  await ask(page, '/');
  await page.getByTestId('menu-item-skills').hover();
  await expect(page.getByTestId('menu-item-release-notes')).toBeVisible();
});

test('a skill drafts a comment, and only Post sends it to Jira', async ({
  page,
  model,
  jira,
}) => {
  const path = `${API}/issue/NW-118/comment`;
  await ready(page);
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+J');
  await expect(page.getByTestId('chat-start')).toBeVisible();

  // / opens the skills; Release notes drafts a comment.
  model.answer('**Clearer price list errors for suppliers**');
  await ask(page, '/');
  await page.getByTestId('menu-item-skills').hover();
  await page.getByTestId('menu-item-release-notes').click();
  const draft = answers(page).last();
  await expect(draft).toContainText('Clearer price list errors');
  expect(
    jira.received({ method: 'POST', path }),
    'a draft waits for Post',
  ).toHaveLength(0);

  await draft.getByTestId('chat-answer-primary').click();
  await expect(page.getByTestId('chat-outcome').last()).toBeVisible();
  const posted = await jira.request({ method: 'POST', path });
  expect(JSON.stringify(posted.body)).toContain('Clearer price list errors');
  expect(model.pending).toBe(0);
});

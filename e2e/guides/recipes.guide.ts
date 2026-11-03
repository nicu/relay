// Recipes (website/guide/recipes.mdx): the Recipes page and its editor,
// running one from an issue's menu or ⌘K, a rule that asks for standup
// notes each morning, and Open in… an outside AI app (in demo mode the link
// is recorded, never opened). The model is the fake one (e2e/fake-model/).

import type { Page } from '@playwright/test';
import { fakeModel } from '../fake-model';
import { issueRow, palette, press, ready, show } from '../helpers';
import { expect, test as shots } from './shots';

const test = shots.extend(fakeModel);

/** Toasts go by themselves; the shots are of what stays. */
const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

/** A rule saved as the Rules page saves one. */
const createRule = (page: Page, rule: unknown) =>
  page.evaluate(
    (rule) =>
      (
        window as unknown as {
          relay: {
            data: {
              mutate(n: string, p: unknown, o: unknown): Promise<unknown>;
            };
          };
        }
      ).relay.data.mutate('ruleCreate', { rule }, { undoable: false }),
    rule,
  );

test('the Recipes page, running one, Open in…, and from a rule', async ({
  page,
  model,
  shot,
}) => {
  await ready(page);
  model.pace = { firstMs: 600, chunkMs: 20 };

  // The Recipes page: every recipe, one open in its editor.
  await show(page, 'recipes');
  await page.getByText('Testing instructions', { exact: true }).click();
  await expect(page.getByTestId('recipe-form-name')).toHaveValue(
    'Testing instructions',
  );
  await shot('recipes/page');

  // Your own: ⌘N, a name and what to ask.
  await press(page, 'Mod+N');
  const name = page.getByTestId('recipe-form-name');
  await expect(name).toHaveValue('New recipe');
  await name.fill('Demo script');
  await name.press('Enter');
  await page
    .getByTestId('recipe-form-prompt')
    .fill(
      'Write a two-minute demo script for this issue for the sprint review: what to click, in order, and what to say at each step. Use the words a user sees.',
    );
  await page.getByTestId('editor-footer-save').click();
  await expect(page.getByTestId('recipe-row-name').last()).toHaveText(
    'Demo script',
  );
  await toastsGone(page);
  await shot('recipes/new-recipe');

  // ⌘K: every recipe for the issue in focus.
  await show(page, 'myWork');
  await issueRow(page, 'NW-118').click();
  await palette(page, 'testing');
  await expect(
    page.getByTestId('palette-item').filter({ hasText: 'NW-118' }).first(),
  ).toBeVisible();
  await shot('recipes/palette');
  await press(page, 'Escape');

  // From an issue's menu: Ask the Assistant ▸ Testing instructions.
  await issueRow(page, 'NW-118').click({ button: 'right' });
  await page.getByTestId('menu-item-ask-the-assistant').hover();
  await expect(
    page.getByTestId('menu-item-testing-instructions'),
  ).toBeVisible();
  await shot('recipes/issue-menu');
  model.answer(TESTING);
  await page.getByTestId('menu-item-testing-instructions').click();
  const answer = page.getByTestId('chat-answer').last();
  await expect(answer).toContainText('Open questions');
  await expect(answer.getByTestId('chat-answer-primary')).toBeVisible();
  await shot('recipes/testing-instructions');

  // Open in ▸ Claude Code: the issue as it is, or with a recipe.
  await issueRow(page, 'NW-118').click({ button: 'right' });
  await page.getByTestId('menu-item-open-in').hover();
  await page.getByTestId('menu-item-claude-code').hover();
  const asItIs = page.getByText('NW-118 as it is', { exact: true });
  await expect(asItIs).toBeVisible();
  await shot('recipes/open-in');
  // In demo mode the link is recorded, not opened; the chat keeps the turn.
  await asItIs.click();
  await expect(page.getByTestId('conversation-handoff')).toBeVisible();
  await toastsGone(page);
  await shot('recipes/handoff');
  // Back to the issue's details, for the rule below.
  await press(page, 'Mod+J');

  // A rule that asks for standup notes each weekday morning.
  await createRule(page, {
    id: 'guide-standup',
    name: 'Standup notes each morning',
    enabled: true,
    when: { kind: 'summary', days: [1, 2, 3, 4, 5], at: '09:15' },
    event: { match: 'all', conditions: [] },
    if: { match: 'all', conditions: [] },
    // oxlint-disable-next-line unicorn/no-thenable -- a rule's Then, as it's stored.
    then: [
      {
        do: 'assistant',
        recipeId: 'standup-notes',
        recipeName: 'Standup notes',
        scope: { kind: 'myWork' },
      },
    ],
    options: { stopOnMatch: false },
  });
  await show(page, 'rules');
  await page.getByText('Weekdays at 9:15').click();
  await expect(page.getByTestId('rule-when-kind')).toContainText('Every');
  await toastsGone(page);
  await shot('recipes/rule');
  expect(model.pending).toBe(0);
});

const TESTING = [
  '## What changed',
  'Price list errors now show next to their row instead of in an email: an unknown product code and a bad currency.',
  '',
  '## Preconditions',
  '- A test supplier, and a price list with one unknown product code and one row in a currency we don’t take.',
  '',
  '## Steps',
  '1. Sign in to the supplier portal as the test supplier.',
  '2. Upload the price list.',
  '   Expected: "Product code not found" next to that row; the other rows go in.',
  '3. Look at the row in the other currency.',
  '   Expected: a message next to the row with the currencies the supplier can use.',
  '',
  '## Edge cases',
  '- Fix the product code and upload again: the message goes and the price goes in.',
  '',
  '## Regressions to check',
  '- A price list with no errors still goes in at once.',
  '',
  '## Open questions',
  '- Missing columns have no message yet: is that in this issue?',
].join('\n');

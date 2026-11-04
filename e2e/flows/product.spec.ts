import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { press, ready, toast, undo } from '../helpers';

// Product knowledge on the demo (src/main/demo/knowledge.ts): Northwind's
// specs in the log and code in the demo repository, synced and indexed in
// the utility process, then asked about from the Product page.

/** Syncs and indexes, as the Product page's Sync does, and waits for it. */
async function synced(page: Page) {
  await press(page, 'Mod+9');
  await expect(page.getByTestId('product-header')).toBeVisible();
  await page.getByTestId('product-sync').click();
  // Indexed: the status line counts what it found.
  await expect(page.getByTestId('product-status').first()).toContainText(
    /concepts/,
    { timeout: 60_000 },
  );
}

async function ask(page: Page, question: string) {
  const box = page.getByTestId('ask-question');
  await box.fill(question);
  await box.press('Enter');
  await expect(page.getByTestId('answer-card')).toBeVisible();
}

const lead = (page: Page) => page.getByTestId('answer-sentence');
const result = (page: Page) => page.getByTestId('answer-result');

test('ask what the product does, and get it from the spec and the code', async ({
  page,
}) => {
  await ready(page);
  await synced(page);

  await ask(page, 'Which file formats does the price list import accept?');

  await expect(result(page)).toContainText(/answered/i);
  await expect(lead(page).first()).toContainText('CSV and XLSX.');
  await expect(lead(page).nth(1)).toContainText('NW-112, Done, in 4.1.0');
  // Its evidence, quoted: the acceptance criterion and the code.
  await expect(
    page.getByTestId('cited-row-quote').filter({
      hasText: 'The price list import accepts CSV and XLSX files.',
    }),
  ).toBeVisible();
  await expect(
    page.getByTestId('cited-row-quote').filter({ hasText: 'ACCEPTED_FORMATS' }),
  ).toBeVisible();
});

test('a rollout Jira calls done is still behind a flag in the code', async ({
  page,
}) => {
  await ready(page);
  await synced(page);

  await ask(
    page,
    'Is the warehouse status rolled out to all customers, or still behind a flag?',
  );

  await expect(result(page)).toContainText(/conflicting/i);
  await expect(page.getByTestId('answer-conflict-reason').first()).toHaveText(
    /rolled out according to Jira; still behind a flag in the code/i,
  );
});

test('nothing written down says so, says what it searched, and takes an answer', async ({
  page,
}) => {
  await ready(page);
  await synced(page);

  await ask(page, 'Do we support gift cards at checkout?');

  await expect(result(page)).toContainText(/no evidence/i);
  await expect(page.getByTestId('answer-searched')).toContainText('northwind');

  await page.getByTestId('answer-record').click();
  const form = page.getByTestId('record-answer');
  await form
    .getByTestId('record-answer-text')
    .fill('Not yet: gift cards are planned for 5.0.');
  await form
    .getByTestId('record-answer-source')
    .fill('Priya confirmed in Teams');
  await form.getByTestId('record-answer-save').click();

  await expect(toast(page)).toHaveText('Recorded answer');
  await undo(page, 'Record answer');
});

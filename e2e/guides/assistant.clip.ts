// Theo's Assistant (docs/plans/docs-tutorials.md › Personas): a tech lead
// who wants AI help on his issues, and nothing in Jira he didn't post. Each
// clip is a small story from where he'd be: NW-118's page, My work. The
// model is the fake one (e2e/fake-model/), answering what each test queues,
// about the demo's NW-118 and its branch in the linked northwind
// repository. The clips of website/guide/assistant-tutorial.mdx; one test
// per clip.

import type { Page } from '@playwright/test';
import { fakeModel } from '../fake-model';
import { openIssue, press, ready, show } from '../helpers';
import { expect, test as clips } from './clips';

const test = clips.extend(fakeModel);
// LM Studio's usual port, so Settings › AI model shows the same endpoint each run.
test.use({ modelPort: 1234 });

const answers = (page: Page) => page.getByTestId('chat-answer');
const box = (page: Page) =>
  page.getByTestId('chat-composer').locator('[contenteditable]');

const section = (page: Page, id: string) =>
  page.locator(`[data-testid="settings-nav-item"][data-section-id="${id}"]`);
const settingRow = (page: Page, id: string) =>
  page.locator(`[data-setting-row="${id}"]`).first();

const QUESTION_ANSWER = [
  'The branch `feature/NW-118-price-list-errors` covers two of the three error states:',
  '',
  '- **Unknown product codes** show inline next to their row.',
  '- **Bad currency codes** show inline, with the currencies the supplier can use.',
  '- **Missing columns** have no commit yet.',
  '',
  'Once missing columns are in and the copy is agreed, it can go to review.',
].join('\n');

// On NW-118's page, Theo asks what's left, and gets it from the branch.
test('ask about an issue', async ({ page, model, clip }) => {
  await ready(page);
  model.pace = { firstMs: 600, chunkMs: 20 };
  await openIssue(page, 'NW-118');
  await clip.record('assistant/ask', async () => {
    await clip.caption(
      'You’re on issue NW-118, which is in progress. What’s still left before review?',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.keys('Mod+J');
    await expect(page.getByTestId('chat-start')).toBeVisible();
    await clip.caption(
      'The panel that opened is the Assistant, an AI chat built into Relay.',
      { flash: page.getByTestId('chat-start') },
    );
    await clip.caption(
      'The Assistant already knows you’re on NW-118. Press ⌘J to open it on any issue.',
    );
    model.answer(
      { calls: [{ name: 'search', input: { pattern: 'currency' } }] },
      QUESTION_ANSWER,
    );
    await clip.click(box(page));
    await clip.type('What’s left before this can go to review?');
    await clip.keys('Mod+Enter');
    await clip.caption(
      'The Assistant reads the issue, its comments, and the code on its branch.',
    );
    const answer = answers(page).last();
    await expect(answer).toContainText('Missing columns');
    await clip.spotlight(answer);
    await clip.caption(
      'The answer says two of the three error states are done.',
    );
    await clip.caption(
      'The third one, missing columns, has no code written yet.',
    );
    await clip.spotlight(null);
    await expect(page.getByTestId('turn-calls-summary')).toBeVisible();
    await clip.spotlight(page.getByTestId('turn-calls-summary'));
    await clip.caption(
      'Every step the Assistant took is listed too, like its search through the code.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'A clear answer from the code itself, and nothing changed in Jira or your code.',
    );
  });
  expect(model.pending).toBe(0);
});

// A release note for NW-118, drafted by a skill and posted only once read.
test('a draft you post, from a skill', async ({ page, model, clip }) => {
  await ready(page);
  model.pace = { firstMs: 600, chunkMs: 20 };
  await openIssue(page, 'NW-118');
  await clip.record('assistant/draft', async () => {
    await clip.caption(
      'Issue NW-118 ships in release 4.2, so it needs a release note.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.keys('Mod+J');
    await expect(page.getByTestId('chat-start')).toBeVisible();
    await clip.click(box(page));
    await clip.type('/');
    await clip.point(page.getByTestId('menu-item-skills'));
    const releaseNotes = page.getByTestId('menu-item-release-notes');
    await expect(releaseNotes).toBeVisible();
    await clip.caption(
      'The Assistant is Relay’s built-in AI chat. Press ⌘J to open it beside the issue.',
    );
    await clip.caption(
      'Typing / in its message box lists your skills, jobs the Assistant knows how to do.',
      { flash: [box(page), page.getByTestId('menu-item-skills')] },
    );
    await clip.spotlight(releaseNotes);
    await clip.caption(
      'The Release notes skill writes a short note for the people who use the product.',
    );
    await clip.spotlight(null);
    model.answer(
      [
        '**Clearer price list errors for suppliers**',
        '',
        'When a price list has an unknown product code or a currency we don’t take, the supplier portal now shows it right next to the row, with what to fix.',
      ].join('\n'),
    );
    await clip.click(releaseNotes);
    const draft = answers(page).last();
    await expect(draft).toContainText('Clearer price list errors');
    await expect(draft.getByTestId('chat-answer-primary')).toBeVisible();
    await clip.spotlight(draft);
    await clip.caption(
      'The Assistant wrote a draft, for you to read first. Nothing has gone to Jira yet.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'If the draft reads well, Post as comment adds it to NW-118 in Jira.',
      { flash: draft.getByTestId('chat-answer-primary') },
    );
    await clip.click(draft.getByTestId('chat-answer-primary'));
    const outcome = page.getByTestId('chat-outcome').last();
    await expect(outcome).toBeVisible();
    await clip.spotlight(outcome);
    await clip.caption(
      'The release note is now a comment on NW-118. Press ⌘Z to take it back.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Written for you, and sent to Jira only when you said so.',
    );
  });
  expect(model.pending).toBe(0);
});

// Before trusting it with his issues: which model, and what leaves.
test('your model, in Settings', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('assistant/model', async () => {
    await clip.caption(
      'Before an AI reads your issues, you’ll want to know which model it is, and where.',
    );
    await clip.keys('Mod+,');
    await clip.click(section(page, 'model'));
    await expect(settingRow(page, 'model.provider')).toBeVisible();
    await clip.caption(
      'In Settings, AI model picks the model behind the Assistant, Relay’s AI chat.',
      { flash: section(page, 'model') },
    );
    await clip.caption('Press ⌘, to open Settings from anywhere in Relay.');
    await clip.spotlight(settingRow(page, 'model.provider'));
    await clip.caption(
      'Provider says where the model runs: on this computer, or Claude or OpenAI.',
    );
    await clip.caption(
      'Claude and OpenAI use your own API key, the one from your account with them.',
    );
    await clip.spotlight(null);
    const settings = page.getByTestId('settings-main');
    const testButton = settings.getByRole('button', {
      name: 'Test',
      exact: true,
    });
    await clip.caption(
      'The Test button checks that the model is reachable and answering.',
      { flash: testButton },
    );
    await clip.click(testButton);
    const connected = settings.getByText('Connected');
    await expect(connected).toBeVisible();
    await clip.spotlight(connected);
    await clip.caption(
      'Connected means the model on this computer answered, so the Assistant is ready.',
    );
    await clip.spotlight(null);
    await clip.spotlight(settingRow(page, 'model.privacy'));
    await clip.caption(
      'What leaves this computer says, in plain words, what is sent and to whom.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Your model, your key, and you always know what the Assistant gets to see.',
    );
  });
});

// NW-118 needs code: Theo hands its chat to Claude Code.
test('open in another app', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+J');
  await expect(page.getByTestId('chat-start')).toBeVisible();
  await clip.record('assistant/open-in', async () => {
    await clip.caption(
      'What’s left on issue NW-118 is coding, best done in Claude Code, Anthropic’s coding agent.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.caption(
      'The chat open beside the issue is the Assistant, Relay’s built-in AI chat.',
      { flash: page.getByTestId('chat-start') },
    );
    await clip.keys('Mod+K');
    await clip.type('Open this chat in Claude Code');
    const entry = page.locator(
      '[data-testid="palette-item"][data-item-id="palette:assistant.openChatInAgent#0"]',
    );
    await expect(entry).toBeVisible();
    await clip.spotlight(entry);
    await clip.caption(
      'Relay’s command menu runs any action by its name. Press ⌘K to open it.',
    );
    await clip.caption(
      'Open this chat in Claude Code hands the Assistant’s chat about NW-118 to Claude Code.',
    );
    await clip.spotlight(null);
    await clip.click(entry);
    const handoff = page.getByTestId('chat-handoff');
    await expect(handoff).toBeVisible();
    await clip.spotlight(handoff);
    await clip.caption(
      'Claude Code opens with a short prompt about NW-118 already typed in.',
    );
    await clip.caption(
      'Claude Code reads the rest of the issue through Relay, so the prompt stays short.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Handed over in one step, and the prompt only goes when you send it.',
    );
  });
});

// A long question: Theo asks, folds it away and carries on.
test('chats keep running in the status bar', async ({ page, model, clip }) => {
  await ready(page);
  // Slow enough to go elsewhere while it writes: its first words come
  // after the chat is folded away and My work is up (the captions between
  // are spoken), so its answer arrives unseen and the run is marked.
  model.pace = { firstMs: 12_000, chunkMs: 40 };
  await openIssue(page, 'NW-118');
  await clip.record('assistant/status-bar', async () => {
    await clip.caption(
      'Some questions take the Assistant, Relay’s AI chat, a while. You don’t need to watch.',
    );
    await clip.keys('Mod+J');
    await expect(page.getByTestId('chat-start')).toBeVisible();
    model.answer(QUESTION_ANSWER);
    await clip.click(box(page));
    await clip.type('What’s left before this can go to review?');
    await clip.keys('Mod+Enter');
    await clip.caption(
      'The question is sent. Fold the chat away with its minimize button, and keep working.',
      { flash: page.getByTestId('chat-window-minimize') },
    );
    await clip.click(page.getByTestId('chat-window-minimize'));
    await clip.keys('g');
    await clip.keys('m');
    await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
    await clip.caption(
      'Go to My work, your list of open issues, while the Assistant writes. Press G, then M.',
      { flash: page.getByTestId('issues-view-title') },
    );
    const runs = page.getByTestId('chat-runs');
    await expect(runs.getByRole('tab')).toHaveCount(1);
    await clip.spotlight(runs);
    await clip.caption(
      'The chat waits in the status bar along the bottom, and is marked once it has answered.',
    );
    await clip.spotlight(null);
    const run = runs.getByRole('tab').first();
    await expect(run.getByTestId('chat-state')).toHaveAttribute(
      'data-state',
      'answered',
      { timeout: 20_000 },
    );
    await clip.beat(1500);
    await clip.click(run);
    await expect(answers(page).last()).toContainText('Missing columns');
    await clip.spotlight(answers(page).last());
    await clip.caption(
      'One click on the chat brings its answer back, right on top of My work.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'You never wait on the Assistant. The answer waits for you.',
    );
  });
  expect(model.pending).toBe(0);
});

// The weekly update, written from what Theo did.
test('a weekly summary', async ({ page, model, clip }) => {
  await ready(page);
  model.pace = { firstMs: 600, chunkMs: 20 };
  await show(page, 'myWork');
  await clip.record('assistant/weekly-summary', async () => {
    await clip.caption(
      'It’s time for your weekly update. What did you actually move forward this week?',
    );
    await clip.click(
      page.locator('[data-testid="sidebar-nav"][data-nav-id="assistant"]'),
    );
    await expect(page.getByTestId('chat-header')).toBeVisible();
    await clip.caption(
      'The Assistant page keeps all your chats with Relay’s AI in one place. Open it from the sidebar.',
      {
        flash: page.locator(
          '[data-testid="sidebar-nav"][data-nav-id="assistant"]',
        ),
      },
    );
    await clip.keys('Mod+N');
    await expect(page.getByTestId('chat-start')).toBeVisible();
    await clip.caption(
      'A new chat is about your work as a whole, not one issue. Press ⌘N for one.',
      { flash: page.getByTestId('chat-start') },
    );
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
    const starter = page.locator(
      '[data-testid="chat-starter"][data-skill-id="weekly-summary"]',
    );
    await clip.spotlight(starter);
    await clip.caption(
      'Weekly summary is a ready-made skill: it sums up what moved in your issues and epics.',
    );
    await clip.spotlight(null);
    await clip.click(starter);
    const summary = answers(page).last();
    await expect(summary).toContainText('Next week');
    await clip.spotlight(summary);
    await clip.caption(
      'The summary groups your week by epic, from your activity and your issues.',
    );
    await clip.caption('The summary ends with what’s planned for next week.');
    await clip.spotlight(null);
    await clip.caption(
      'Your weekly update, written in seconds and ready to paste.',
    );
  });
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

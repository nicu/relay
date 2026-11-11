import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import type { ChangeSet } from '../../../shared/change-sets/model';
import { MockInbox, MockInboxItem } from '../../../test/mocks/inbox.mock';
import { renderApp } from '../../../test/render';
import { setInboxCursor } from '../../hooks/useInboxCursor';
import { InboxDetailContainer } from '../InboxDetailContainer';
import { InboxPageContainer } from '../InboxPageContainer';

// A change set proposed for review, in Inbox: tick, edit, apply.

const SOURCE = 'Ana: the export crashes on an empty list. PAY-12 moves to 2.4.';

const SET: ChangeSet = {
  id: 'changes-1',
  source: { kind: 'mcp', label: 'Claude Code' },
  sourceText: SOURCE,
  ops: [
    {
      id: 'op-1',
      kind: 'comment',
      issueKey: 'PAY-12',
      body: 'Moved to 2.4.',
      evidence: {
        quote: 'PAY-12 moves to 2.4',
        start: SOURCE.indexOf('PAY-12'),
        end: SOURCE.indexOf('PAY-12') + 19,
      },
    },
    {
      id: 'op-2',
      kind: 'createIssue',
      projectKey: 'PAY',
      type: 'Bug',
      summary: 'Export crashes on an empty list',
      duplicateOf: { key: 'PAY-7', summary: 'Export crash, empty list' },
    },
    {
      id: 'op-3',
      kind: 'setField',
      issueKey: 'PAY-12',
      field: 'fixVersions',
      value: ['2.4'],
      evidence: { quote: 'never said' },
    },
  ],
  rejected: [{ op: { kind: 'comment' }, reason: "OPS-1 isn't in scope." }],
  status: 'pending',
  createdAt: 1,
  decidedAt: null,
};

beforeEach(() => {
  setInboxCursor({ current: null, picked: new Set(), anchor: null });
});

async function renderReview() {
  globalThis.fakeBridge.answer(
    'inbox',
    MockInbox({
      items: [
        MockInboxItem({
          id: 'changes:changes-1',
          group: 'ask',
          unread: false,
          changeSet: SET,
        }),
      ],
      snoozed: [],
      clearedToday: [],
    }),
  );
  const rendered = renderApp(
    <>
      <InboxPageContainer />
      <InboxDetailContainer />
    </>,
  );
  const review = await screen.findByTestId('change-set');
  return { ...rendered, review };
}

const op = (review: HTMLElement, id: string) =>
  review.querySelector<HTMLElement>(
    `[data-testid="change-set-op"][data-op="${id}"]`,
  )!;

it('shows each op with its evidence, and starts what looks wrong unticked', async () => {
  const { review } = await renderReview();
  expect(op(review, 'op-1').dataset.checked).toBe('true');
  // A likely duplicate, and a quote that isn't in the text, wait to be ticked.
  expect(op(review, 'op-2').dataset.checked).toBe('false');
  expect(op(review, 'op-3').dataset.checked).toBe('false');
  expect(within(op(review, 'op-2')).getByText(/Looks like PAY-7/)).toBeTruthy();
  const evidence = within(op(review, 'op-1')).getByTestId(
    'change-set-evidence',
  );
  expect(evidence.querySelector('mark')?.textContent).toBe(
    'PAY-12 moves to 2.4',
  );
  expect(screen.getByTestId('change-set-rejected').textContent).toContain(
    "OPS-1 isn't in scope.",
  );
});

it('applies the ticked ops, as edited', async () => {
  const { bridge, review } = await renderReview();
  fireEvent.change(within(op(review, 'op-1')).getByTestId('change-set-text'), {
    target: { value: 'Moved to 2.4, says Ana.' },
  });
  act(() =>
    fireEvent.click(
      within(op(review, 'op-2')).getByTestId('change-set-row-open'),
    ),
  );
  const apply = await screen.findByRole('button', { name: /Apply 2 changes/ });
  act(() => fireEvent.click(apply));
  await waitFor(() =>
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'changes.apply',
      params: {
        id: 'changes-1',
        opIds: ['op-1', 'op-2'],
        edits: { 'op-1': 'Moved to 2.4, says Ana.' },
      },
    }),
  );
});

it('dismisses from ⌘K’s row for the open item', async () => {
  const { bridge } = await renderReview();
  act(() => bridge.dispatch('changes.dismissShown'));
  await waitFor(() =>
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'changes.dismiss',
      params: { id: 'changes-1' },
    }),
  );
});

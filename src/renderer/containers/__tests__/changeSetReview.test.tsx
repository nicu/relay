import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ChangeSet } from '../../../shared/change-sets/model';
import type { PendingMcpRequest } from '../../../shared/mcp';
import { pageView } from '../../../shared/pages';
import { renderApp } from '../../../test/render';
import { MockChangeSet } from '../../../test/mocks/src/shared/change-sets/model.mock';
import { MockPendingMcpRequest } from '../../../test/mocks/src/shared/mcp.mock';
import { useWindowDialogs } from '../../hooks/useWindowDialogs';
import { ChangeSetReviewContainer } from '../ChangeSetReviewContainer';
import { runCommand } from '../../hooks/useCommands';
import { useReviewQueue } from '../../hooks/useReviewQueue';
import { ReviewStatusPresenter } from '../../presenters/ReviewStatusPresenter';
import { reviewStatusTitle } from '../../view-models/review';

// Change sets proposed for review, in their own dialog (not Inbox): the
// title bar's `N to review` opens the oldest; tick, edit, apply or dismiss.
// MCP clients' writes waiting for approval join the same queue.

const SOURCE = 'Ana: the export crashes on an empty list. PAY-12 moves to 2.4.';

const SET = MockChangeSet({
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
  rejected: [{ op: { kind: 'comment' }, reason: 'OPS-1 isn’t in scope.' }],
  status: 'pending',
  createdAt: 1,
});

const LATER = MockChangeSet({
  id: 'changes-2',
  source: { kind: 'skill', label: 'Possible bugs', issueKey: 'PAY-3' },
  ops: [{ id: 'op-1', kind: 'comment', issueKey: 'PAY-3', body: 'A bug.' }],
  rejected: [],
  status: 'pending',
  createdAt: 2,
});

/** An MCP client's write waiting for approval, between the two sets. */
const REQUEST = MockPendingMcpRequest({
  id: 'request-1',
  clientLabel: 'Claude Code',
  tool: 'add_comment',
  summary: 'Comment on PAY-12: “Done”',
  createdAt: 1.5,
  args: { key: 'PAY-12', body: 'Done' },
});

let pending: ChangeSet[] = [];
let requests: PendingMcpRequest[] = [];

beforeEach(() => {
  pending = [SET, LATER];
  requests = [];
});

function Window() {
  const dialogs = useWindowDialogs({
    page: pageView('inbox', () => undefined),
    listIssue: null,
    shownIssue: () => null,
  });
  const toReview = useReviewQueue().items;
  return (
    <>
      {/* The `N to review` count, as the window draws it (the sidebar's
          footer; it was the title bar's). */}
      {toReview.length > 0 && (
        <ReviewStatusPresenter
          count={toReview.length}
          title={reviewStatusTitle(toReview)}
          onOpen={() => void runCommand('changes.review', undefined)}
        />
      )}
      {/* As WindowDialogsContainer draws it (its other dialogs left out). */}
      {dialogs.changeReview && (
        <ChangeSetReviewContainer
          key={dialogs.changeReview.id}
          request={dialogs.changeReview}
          onStep={(id, decided) =>
            dialogs.setChangeReview({ id, queue: true, decided })
          }
          onClose={() => dialogs.setChangeReview(null)}
        />
      )}
    </>
  );
}

function renderWindow() {
  const bridge = globalThis.fakeBridge;
  // The title bar's other statuses: nothing waiting, no errors.
  bridge.setStore('outbox', { entries: [] } as never);
  bridge.setStore('errors.unseen', 0);
  bridge.answer('changeSets', () => pending);
  bridge.answer('mcpRequests', () => requests);
  bridge.onMutation('mcpRequestApprove', ({ id }: { id: string }) => {
    requests = requests.filter((request) => request.id !== id);
  });
  bridge.onMutation('mcpRequestDeny', ({ id }: { id: string }) => {
    requests = requests.filter((request) => request.id !== id);
  });
  bridge.onCommand('changes.apply', () => {
    pending = pending.filter((set) => set.id !== SET.id);
    return {
      applied: ['op-1', 'op-2'],
      unchanged: [],
      refused: [],
      created: {},
    };
  });
  bridge.onCommand('changes.dismiss', ({ id }: { id: string }) => {
    pending = pending.filter((set) => set.id !== id);
  });
  return renderApp(<Window />);
}

/** Opens the review as the title bar's `N to review` does. */
async function openFromTitleBar() {
  const status = await screen.findByTestId('review-status');
  act(() => fireEvent.click(status));
  return screen.findByTestId('change-set');
}

const op = (review: HTMLElement, id: string) =>
  review.querySelector<HTMLElement>(
    `[data-testid="change-set-op"][data-op="${id}"]`,
  )!;

const decided = (bridge: typeof globalThis.fakeBridge) =>
  bridge.calls.filter(
    (call) =>
      call.kind === 'command' &&
      (call.name === 'changes.apply' || call.name === 'changes.dismiss'),
  );

it('shows how many wait in the title bar, and hides with none', async () => {
  const { bridge } = renderWindow();
  const status = await screen.findByTestId('review-status');
  expect(status.textContent).toContain('2 to review');
  pending = [];
  act(() => bridge.changed(['change_sets']));
  await waitFor(() => expect(screen.queryByTestId('review-status')).toBeNull());
});

it('opens the oldest with each op’s evidence, and starts what looks wrong unticked', async () => {
  renderWindow();
  const review = await openFromTitleBar();
  expect(screen.getByTestId('change-set-dialog-title').textContent).toBe(
    'Claude Code proposes 3 changes',
  );
  expect(screen.getByTestId('change-set-dialog-meta').textContent).toBe(
    '1 of 2',
  );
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
    'OPS-1 isn’t in scope.',
  );
});

it('applies the ticked ops, as edited, then steps to the next set', async () => {
  const { bridge } = renderWindow();
  const review = await openFromTitleBar();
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
  // Opened from the title bar: the next one waiting shows.
  await waitFor(() =>
    expect(screen.getByTestId('change-set-dialog-title').textContent).toBe(
      'Possible bugs proposes 1 change from PAY-3',
    ),
  );
  act(() => fireEvent.click(screen.getByTestId('change-set-dismiss')));
  await waitFor(() =>
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'changes.dismiss',
      params: { id: 'changes-2' },
    }),
  );
  // None left: it closes.
  await waitFor(() =>
    expect(screen.queryByTestId('change-set-dialog')).toBeNull(),
  );
});

it('opens on the set a skill run here proposed; ↵ applies it and closes', async () => {
  const { bridge } = renderWindow();
  await screen.findByTestId('review-status');
  // What main runs in the window a change-set skill ran from.
  act(() => bridge.dispatch('changes.review', { id: 'changes-1' }));
  const review = await screen.findByTestId('change-set');
  act(() => {
    fireEvent.keyDown(
      within(op(review, 'op-1')).getByTestId('change-set-row-open'),
      { key: 'Enter' },
    );
  });
  await waitFor(() =>
    expect(decided(bridge)).toEqual([
      {
        kind: 'command',
        name: 'changes.apply',
        params: { id: 'changes-1', opIds: ['op-1'], edits: {} },
      },
    ]),
  );
  // Opened on one set: it closes, though another waits.
  await waitFor(() =>
    expect(screen.queryByTestId('change-set-dialog')).toBeNull(),
  );
});

it('closes on Esc without deciding, the set still waiting', async () => {
  const { bridge } = renderWindow();
  await openFromTitleBar();
  act(() => {
    fireEvent.keyDown(window, { key: 'Escape' });
  });
  await waitFor(() =>
    expect(screen.queryByTestId('change-set-dialog')).toBeNull(),
  );
  expect(decided(bridge)).toEqual([]);
  expect(screen.getByTestId('review-status').textContent).toContain(
    '2 to review',
  );
});

it('keeps the set open, saying why, when nothing of it could be written', async () => {
  const { bridge } = renderWindow();
  bridge.onCommand('changes.apply', () => ({
    applied: [],
    unchanged: [],
    refused: [{ opId: 'op-1', error: 'PAY-12 isn’t stored.' }],
    created: {},
  }));
  await openFromTitleBar();
  act(() => fireEvent.click(screen.getByTestId('change-set-apply')));
  const error = await screen.findByTestId('change-set-error');
  expect(error.textContent).toBe('PAY-12 isn’t stored.');
  expect(screen.getByTestId('change-set-dialog')).toBeTruthy();
});

describe('an MCP request waiting for approval', () => {
  const mutated = (bridge: typeof globalThis.fakeBridge) =>
    bridge.calls.filter((call) => call.kind === 'mutation');

  it('counts in the title bar with the change sets', async () => {
    requests = [REQUEST];
    const { bridge } = renderWindow();
    const status = await screen.findByTestId('review-status');
    expect(status.textContent).toContain('3 to review');
    pending = [];
    act(() => bridge.changed(['change_sets']));
    await waitFor(() =>
      expect(screen.getByTestId('review-status').textContent).toContain(
        '1 to review',
      ),
    );
    requests = [];
    act(() => bridge.changed(['mcp_requests']));
    await waitFor(() =>
      expect(screen.queryByTestId('review-status')).toBeNull(),
    );
  });

  it('is stepped to in turn, oldest first, and approved with ↵', async () => {
    requests = [REQUEST];
    const { bridge } = renderWindow();
    await openFromTitleBar();
    act(() => fireEvent.click(screen.getByTestId('change-set-dismiss')));
    // The request is next: drawn as it was in Inbox, in the same frame.
    const dialog = await screen.findByTestId('mcp-request-dialog');
    expect(screen.getByTestId('mcp-request-dialog-title').textContent).toBe(
      'Claude Code wants to comment on PAY-12: “Done”',
    );
    expect(screen.getByTestId('mcp-request-dialog-meta').textContent).toBe(
      '1 of 2',
    );
    expect(screen.getByTestId('mcp-request-note').textContent).toContain(
      'Claude Code',
    );
    expect(
      within(dialog).getByTestId('mcp-request-facts').textContent,
    ).toContain('add_comment');
    act(() => {
      fireEvent.keyDown(within(dialog).getByTestId('mcp-request-details'), {
        key: 'Enter',
      });
    });
    await waitFor(() =>
      expect(mutated(bridge)).toEqual([
        {
          kind: 'mutation',
          name: 'mcpRequestApprove',
          params: { id: 'request-1' },
        },
      ]),
    );
    // Then the last change set.
    await waitFor(() =>
      expect(screen.getByTestId('change-set-dialog-title').textContent).toBe(
        'Possible bugs proposes 1 change from PAY-3',
      ),
    );
  });

  it('is denied from the dialog, which closes on one opened by id', async () => {
    requests = [REQUEST];
    const { bridge } = renderWindow();
    await screen.findByTestId('review-status');
    // What an approval's undo runs: the review opened on that request.
    act(() => bridge.dispatch('changes.review', { id: 'request-1' }));
    await screen.findByTestId('mcp-request-dialog');
    act(() => fireEvent.click(screen.getByTestId('mcp-request-deny')));
    await waitFor(() =>
      expect(mutated(bridge)).toEqual([
        {
          kind: 'mutation',
          name: 'mcpRequestDeny',
          params: { id: 'request-1' },
        },
      ]),
    );
    await waitFor(() =>
      expect(screen.queryByTestId('mcp-request-dialog')).toBeNull(),
    );
    expect(screen.queryByTestId('change-set-dialog')).toBeNull();
  });

  it('closes on Esc without deciding, still waiting', async () => {
    requests = [REQUEST];
    pending = [];
    const { bridge } = renderWindow();
    const status = await screen.findByTestId('review-status');
    act(() => fireEvent.click(status));
    await screen.findByTestId('mcp-request-dialog');
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    await waitFor(() =>
      expect(screen.queryByTestId('mcp-request-dialog')).toBeNull(),
    );
    expect(mutated(bridge)).toEqual([]);
    expect(screen.getByTestId('review-status').textContent).toContain(
      '1 to review',
    );
  });

  it('stays open, saying why, when the decision fails', async () => {
    requests = [REQUEST];
    pending = [];
    const { bridge } = renderWindow();
    bridge.onMutation('mcpRequestApprove', () => {
      throw new Error('This request expired.');
    });
    const status = await screen.findByTestId('review-status');
    act(() => fireEvent.click(status));
    await screen.findByTestId('mcp-request-dialog');
    act(() => fireEvent.click(screen.getByTestId('mcp-request-approve')));
    const error = await screen.findByTestId('mcp-request-error');
    expect(error.textContent).toBe('This request expired.');
    expect(screen.getByTestId('mcp-request-dialog')).toBeTruthy();
  });
});

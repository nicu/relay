import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SKILLS } from '../../../shared/skills';
import type { Capture, CaptureSummary } from '../../../shared/capture';
import { captureSummary, readCapture } from '../../../shared/capture';
import type { InboxItem } from '../../../shared/data/inbox';
import { MockInbox, MockInboxItem } from '../../../test/mocks/inbox.mock';
import { MockIssue } from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import { useCommandHandler } from '../../hooks/useCommands';
import { setInboxCursor } from '../../hooks/useInboxCursor';
import { CaptureContainer } from '../CaptureContainer';
import { InboxPageContainer } from '../InboxPageContainer';
import { IssueCapturesContainer } from '../IssueCapturesContainer';
import { MenuHostContainer } from '../MenuHostContainer';

// jsdom has no popover API; menus float in the top layer.
beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const CHAT = `[10:02] Tom Becker: Lead time shows 0 days (NW-121)
[10:04] Priya Nair: Show "Not set" instead`;

const CAPTURE: Capture = {
  id: 'cap-1',
  text: CHAT,
  ...readCapture(CHAT),
  createdAt: Date.now() - 60_000,
  keys: ['NW-121'],
  issueKey: null,
  epicKey: null,
  projectKey: null,
  actions: [{ kind: 'comment', key: 'NW-7', at: 1 }],
};
const SUMMARY: CaptureSummary = captureSummary(CAPTURE);

const shown = vi.fn();
const opened = vi.fn();

/** What a window mounts around Inbox: menus, and where shows and opens go. */
function Window({ children }: { children?: React.ReactNode }) {
  useCommandHandler('capture.show', ({ id }) => shown(id));
  useCommandHandler('issue.open', ({ key }) => opened(key));
  return (
    <>
      {children}
      <MenuHostContainer />
    </>
  );
}

beforeEach(() => {
  shown.mockReset();
  opened.mockReset();
  const bridge = globalThis.fakeBridge;
  bridge.answer('capture', CAPTURE);
  bridge.answer('captures', [SUMMARY]);
  bridge.answer('issueList', []);
  bridge.answer('findIssues', ((params: { text: string }) =>
    params.text === 'NW-121'
      ? [MockIssue({ key: 'NW-121', summary: 'Supplier lead times page' })]
      : []) as never);
});

describe('a capture in Inbox’s panel', () => {
  it('shows what was read from it, its messages under who said them, the keys it names and what was made', async () => {
    renderApp(
      <Window>
        <CaptureContainer id="cap-1" />
      </Window>,
    );
    const capture = await screen.findByTestId('capture');
    expect(within(capture).getByTestId('capture-facts')).toHaveTextContent(
      'SourceChat',
    );
    expect(within(capture).getByTestId('capture-facts')).toHaveTextContent(
      'PeopleTom Becker, Priya Nair',
    );
    expect(
      within(capture)
        .getAllByTestId('capture-speaker')
        .map((one) => one.textContent),
    ).toEqual(['Tom Becker · 10:02', 'Priya Nair · 10:04']);
    expect(within(capture).getByTestId('capture-key')).toHaveTextContent(
      'NW-121',
    );
    expect(within(capture).getByTestId('capture-made')).toHaveTextContent(
      'Commented on NW-7',
    );
  });
});

describe('an issue’s rail', () => {
  it('lists the captures linked to it; a row shows it in Inbox', async () => {
    const reads: unknown[] = [];
    globalThis.fakeBridge.answer('captures', ((params: unknown) => {
      reads.push(params);
      return [SUMMARY];
    }) as never);
    renderApp(
      <Window>
        <IssueCapturesContainer issueKey="NW-121" />
      </Window>,
    );
    const section = await screen.findByTestId('issue-captures');
    expect(reads).toContainEqual({ issueKey: 'NW-121' });
    const row = within(section).getByTestId('capture-row');
    expect(row).toHaveTextContent('Lead time shows 0 days (NW-121)');
    expect(row).toHaveTextContent('Chat · Tom Becker, Priya Nair');
    // A rail list opens its row on a double click or Enter, as Code's does.
    fireEvent.doubleClick(row);
    await waitFor(() => expect(shown).toHaveBeenCalledWith('cap-1'));
  });

  it('shows nothing while none is linked', async () => {
    globalThis.fakeBridge.answer('captures', []);
    const { container } = renderApp(
      <Window>
        <IssueCapturesContainer issueKey="NW-1" />
      </Window>,
    );
    await waitFor(() =>
      expect(globalThis.fakeBridge.reads.captures).toBeGreaterThan(0),
    );
    expect(
      container.querySelector('[data-testid="issue-captures"]'),
    ).toBeNull();
  });
});

describe('Inbox’s Captured group', () => {
  const item: InboxItem = MockInboxItem({
    id: 'capture:cap-1',
    group: 'capture',
    capture: SUMMARY,
    events: [],
    unread: true,
  });

  async function renderInbox() {
    const bridge = globalThis.fakeBridge;
    bridge.answer(
      'inbox',
      MockInbox({ items: [item], snoozed: [], clearedToday: [] }),
    );
    bridge.onCommand('capture.newDraft', () => ({ key: 'D-4' }));
    setInboxCursor({
      current: 'capture:cap-1',
      picked: new Set(),
      anchor: null,
    });
    renderApp(
      <Window>
        <InboxPageContainer />
      </Window>,
    );
    return bridge;
  }

  it('shows a capture row under its source, its first words as the line', async () => {
    await renderInbox();
    const row = await screen.findByTestId('inbox-item');
    expect(within(row).getByTestId('inbox-item-key')).toHaveTextContent('Chat');
    expect(within(row).getByTestId('inbox-item-title')).toHaveTextContent(
      'Lead time shows 0 days (NW-121)',
    );
    expect(screen.getByText('Captured')).toBeInTheDocument();
  });

  it('drafts an issue from the open capture and opens it', async () => {
    const bridge = await renderInbox();
    await screen.findByTestId('inbox-item');
    act(() => bridge.dispatch('capture.draftIssue'));
    await waitFor(() => expect(opened).toHaveBeenCalledWith('D-4'));
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'capture.newDraft',
      params: { id: 'cap-1' },
    });
  });

  it('extracts with a skill that reads text', async () => {
    const bridge = await renderInbox();
    bridge.answer('skills', DEFAULT_SKILLS);
    bridge.onCommand('capture.runSkill', () => ({
      conversationId: 'chat-7',
      turnId: 'turn-7',
    }));
    await screen.findByTestId('inbox-item');
    act(() => bridge.dispatch('capture.extract'));
    const choice = await screen.findByText('Extract tickets');
    // Only skills that read text are offered.
    expect(screen.queryByText('Weekly summary')).toBeNull();
    fireEvent.click(choice);
    await waitFor(() =>
      expect(bridge.calls).toContainEqual({
        kind: 'command',
        name: 'capture.runSkill',
        params: { id: 'cap-1', skillId: 'extract-tickets' },
      }),
    );
  });

  it('comments on an issue it names, chosen from a menu', async () => {
    const bridge = await renderInbox();
    await screen.findByTestId('inbox-item');
    act(() => bridge.dispatch('capture.commentOnIssue'));
    const choice = await screen.findByText('Supplier lead times page');
    fireEvent.click(choice);
    await waitFor(() =>
      expect(bridge.calls).toContainEqual({
        kind: 'command',
        name: 'capture.comment',
        params: { id: 'cap-1', key: 'NW-121' },
      }),
    );
  });

  it('takes ⌘V on the page as Capture Clipboard; a field keeps its paste', async () => {
    const bridge = await renderInbox();
    await screen.findByTestId('inbox-item');
    fireEvent(document.body, new Event('paste', { bubbles: true }));
    await waitFor(() =>
      expect(bridge.calls).toContainEqual({
        kind: 'command',
        name: 'capture.fromClipboard',
        params: undefined,
      }),
    );
    const field = document.createElement('input');
    document.body.append(field);
    const before = bridge.calls.length;
    fireEvent(field, new Event('paste', { bubbles: true }));
    expect(bridge.calls.length).toBe(before);
    field.remove();
  });
});

import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { MockInbox, MockInboxItem } from '../../../test/mocks/inbox.mock';
import { renderApp } from '../../../test/render';
import { setInboxCursor, useInboxCursor } from '../../hooks/useInboxCursor';
import { InboxPageContainer } from '../InboxPageContainer';

function OpenItem() {
  const [cursor] = useInboxCursor();
  return <output data-testid="open-item">{cursor.current}</output>;
}

const inboxOf = (...ids: string[]) =>
  MockInbox({
    items: ids.map((id) =>
      MockInboxItem({ id, unread: true, group: 'comment' }),
    ),
    snoozed: [],
    clearedToday: [],
  });

/** The items marked read so far, in order. */
const read = () =>
  globalThis.fakeBridge.calls.flatMap((call) =>
    call.kind === 'mutation' && call.name === 'inboxMarkRead'
      ? (call.params as { ids: string[] }).ids
      : [],
  );

/** Lets effects and the writes they start settle. */
const settle = () => act(async () => {});

beforeEach(() => {
  setInboxCursor({
    current: null,
    picked: new Set(),
    anchor: null,
    openedBySelf: null,
  });
});

async function renderInbox(...ids: string[]) {
  globalThis.fakeBridge.answer('inbox', inboxOf(...ids));
  const { bridge } = renderApp(
    <>
      <InboxPageContainer />
      <OpenItem />
    </>,
  );
  const open = await screen.findByTestId('open-item');
  await waitFor(() => expect(open).toHaveTextContent(ids[0]));
  return { bridge, open };
}

it('opens the first item by itself without reading it', async () => {
  await renderInbox('a', 'b');
  await settle();
  expect(read()).toEqual([]);
});

it('reads an item the user goes to, the first one too once gone back to', async () => {
  await renderInbox('a', 'b');

  act(() => setInboxCursor({ current: 'b' }));
  await waitFor(() => expect(read()).toEqual(['b']));

  act(() => setInboxCursor({ current: 'a' }));
  await waitFor(() => expect(read()).toEqual(['b', 'a']));
});

it('reads the item it opened once the user chooses that one', async () => {
  await renderInbox('a', 'b');
  await settle();

  act(() => setInboxCursor({ current: 'a' }));
  await waitFor(() => expect(read()).toEqual(['a']));
});

it('opens the first item in place of one that went, still unread', async () => {
  const { bridge, open } = await renderInbox('a', 'b');
  act(() => setInboxCursor({ current: 'b' }));
  await waitFor(() => expect(read()).toEqual(['b']));

  bridge.answer('inbox', inboxOf('a'));
  act(() => bridge.changed(['inbox_state']));
  await waitFor(() => expect(open).toHaveTextContent('a'));
  await settle();
  expect(read()).toEqual(['b']);
});

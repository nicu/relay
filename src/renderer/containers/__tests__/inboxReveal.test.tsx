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
      MockInboxItem({ id, unread: false, group: 'comment' }),
    ),
    snoozed: [],
    clearedToday: [],
  });

beforeEach(() => {
  setInboxCursor({ current: null, picked: new Set(), anchor: null });
});

async function renderInbox() {
  globalThis.fakeBridge.answer('inbox', inboxOf('a', 'b'));
  const { bridge } = renderApp(
    <>
      <InboxPageContainer />
      <OpenItem />
    </>,
  );
  return { bridge, open: await screen.findByTestId('open-item') };
}

it('opens the item an undo brought back, though the command comes first', async () => {
  const { bridge, open } = await renderInbox();
  await waitFor(() => expect(open).toHaveTextContent('a'));

  act(() => bridge.dispatch('inbox.reveal', { ids: ['back'] }));
  expect(open).toHaveTextContent('a');

  bridge.answer('inbox', inboxOf('back', 'a', 'b'));
  act(() => bridge.changed(['inbox_state']));
  await waitFor(() => expect(open).toHaveTextContent('back'));
});

it('opens an item that is already here at once', async () => {
  const { bridge, open } = await renderInbox();
  await waitFor(() => expect(open).toHaveTextContent('a'));

  act(() => bridge.dispatch('inbox.reveal', { ids: ['b'] }));
  expect(open).toHaveTextContent('b');
});

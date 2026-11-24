import { screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MockInbox, MockInboxItem } from '../../../test/mocks/inbox.mock';
import { renderApp } from '../../../test/render';
import { expectEveryControlHasTestId } from '../../../test/testIds';
import { InboxPageContainer } from '../InboxPageContainer';

it('renders Inbox from typed mocks through the real hooks', async () => {
  const bridge = globalThis.fakeBridge;
  bridge.answer(
    'inbox',
    MockInbox({
      items: [MockInboxItem({ title: 'Ana moved it' } as never)],
      snoozed: [],
    }),
  );
  const { container } = renderApp(<InboxPageContainer />);
  await waitFor(() => expect(bridge.reads.inbox).toBeGreaterThan(0));
  expect(
    await screen.findByTestId('list-page-header-heading'),
  ).toHaveTextContent('Inbox');
  expect(await screen.findByTestId('inbox-item')).toBeInTheDocument();
  expectEveryControlHasTestId(container);
});

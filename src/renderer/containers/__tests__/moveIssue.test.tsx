import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderApp } from '../../../test/render';
import { MoveIssueContainer } from '../MoveIssueContainer';

// The Move dialog's `then` (docs/plans/status-walk-plugin.md): a plugin's
// walk that stopped for time goes on once the move is made.

it('runs what waits on the move once it’s made', async () => {
  const bridge = globalThis.fakeBridge;
  bridge.onCommand('issues.move', () => ({ state: 'moved' }));
  const then = {
    call: {
      id: 'plugins.run' as const,
      params: {
        command: 'status-walk.walk',
        context: { key: 'NW-121', statusId: '1', status: 'To Do' },
      },
    },
  };
  const { user } = renderApp(
    <MoveIssueContainer
      request={{
        key: 'NW-121',
        statusId: '3',
        prepared: {
          to: { id: '3', name: 'In Progress', category: 'indeterminate' },
          asks: { fields: [], worklog: 'required' },
        },
        then,
      }}
      onClose={() => {}}
    />,
  );
  await user.type(await screen.findByTestId('worklog-fields-duration'), '45m');
  await user.click(screen.getByTestId('move-issue-submit'));
  // The move, then what waited on it, in that order.
  const made = () =>
    bridge.calls.filter(
      (call) => call.name === 'issues.move' || call.name === 'plugins.run',
    );
  await expect
    .poll(() => made().map((call) => call.name))
    .toEqual(['issues.move', 'plugins.run']);
  expect(made()[1]).toMatchObject({ params: then.call.params });
});

it('runs nothing more when the move wasn’t made', async () => {
  const bridge = globalThis.fakeBridge;
  bridge.onCommand('issues.move', () => ({ state: 'gone' }));
  const { user } = renderApp(
    <MoveIssueContainer
      request={{
        key: 'NW-121',
        statusId: '3',
        prepared: {
          to: { id: '3', name: 'In Progress', category: 'indeterminate' },
          asks: { fields: [], worklog: 'required' },
        },
        then: { call: { id: 'plugins.run', params: { command: 'x.y' } } },
      }}
      onClose={() => {}}
    />,
  );
  await user.type(await screen.findByTestId('worklog-fields-duration'), '45m');
  await user.click(screen.getByTestId('move-issue-submit'));
  await expect
    .poll(() => bridge.calls.map((call) => call.name))
    .toContain('issues.move');
  expect(bridge.calls.map((call) => call.name)).not.toContain('plugins.run');
});

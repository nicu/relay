import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import issueToolsJson from '../../../plugins/issue-tools/plugin.json';
import { MockIssue } from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import {
  parseManifest,
  type PluginInfo,
} from '../../../shared/plugins/manifest';
import { pluginViewOf } from '../../../shared/plugins/views';
import { setIssueCursor } from '../../hooks/useIssueCursor';
import type { PluginFormRequest } from '../../hooks/usePluginForm';
import { PluginFormContainer } from '../PluginFormContainer';
import { PluginViewPageContainer } from '../PluginViewPageContainer';
import { PluginViewPanelContainer } from '../PluginViewPanelContainer';

const issueTools: PluginInfo = {
  manifest: parseManifest(issueToolsJson),
  access: 'read-write',
  error: null,
  stopped: null,
  settings: { label: 'follow-up', staleDays: '14', badges: false },
  secrets: [],
  writesAllowed: true,
};

beforeEach(() => {
  globalThis.fakeBridge.setStore('plugins.list', [issueTools]);
  setIssueCursor({ view: null, key: null });
});

const request: PluginFormRequest = {
  command: 'issue-tools.followUpWith',
  context: { keys: ['ONE-1'] },
  asks: {
    title: 'Follow up on ONE-1',
    submit: 'Follow up',
    fields: [
      { key: 'note', label: 'Note', type: 'multiline', required: true },
      { key: 'due', label: 'Due', type: 'date' },
      { key: 'label', label: 'Label it', type: 'toggle', default: true },
    ],
    errors: {},
  },
};

const field = (key: string) =>
  document.querySelector(
    `[data-testid="plugin-form-field"][data-field-id="${key}"]`,
  )!;

it('checks a form before the plugin sees it, then sends the answers', async () => {
  const onClose = vi.fn();
  const { user, bridge } = renderApp(
    <PluginFormContainer request={request} onClose={onClose} />,
  );
  expect(screen.getByTestId('plugin-form')).toHaveTextContent('Issue Tools');

  await user.click(screen.getByTestId('plugin-form-submit'));
  expect(
    document.querySelector(
      '[data-testid="plugin-form-field-error"][data-field-id="note"]',
    ),
  ).toHaveTextContent('Note is required.');
  expect(bridge.calls.some((call) => call.name === 'plugins.run')).toBe(false);

  bridge.onCommand('plugins.run', () => ({ key: 'ONE-1' }));
  await user.type(field('note') as HTMLElement, 'Check the copy');
  await user.click(screen.getByTestId('plugin-form-submit'));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(bridge.calls.at(-1)).toMatchObject({
    name: 'plugins.run',
    params: {
      command: 'issue-tools.followUpWith',
      context: { keys: ['ONE-1'] },
      answers: { note: 'Check the copy', due: '', label: true },
    },
  });
});

it('stays open when the plugin asks again, showing its errors and what was typed', async () => {
  const onClose = vi.fn();
  const { user, bridge } = renderApp(
    <PluginFormContainer
      request={{
        ...request,
        asks: { ...request.asks, errors: { due: 'Pick a later day.' } },
        answers: { note: 'Typed before', due: '2020-01-01' },
      }}
      onClose={onClose}
    />,
  );
  expect(field('note')).toHaveValue('Typed before');
  expect(
    document.querySelector(
      '[data-testid="plugin-form-field-error"][data-field-id="due"]',
    ),
  ).toHaveTextContent('Pick a later day.');

  bridge.onCommand('plugins.run', () => ({ asks: request.asks }));
  await user.click(screen.getByTestId('plugin-form-submit'));
  await waitFor(() =>
    expect(bridge.calls.at(-1)).toMatchObject({ name: 'plugins.run' }),
  );
  expect(onClose).not.toHaveBeenCalled();
});

const view = 'issue-tools.followUps';
const viewData = {
  ...pluginViewOf({
    search: 'Search follow-ups',
    sections: [
      {
        id: 'stale',
        title: 'Stale',
        rows: [{ title: 'Fix login', issueKey: 'ONE-1' }],
      },
      {
        id: 'projects',
        title: 'Projects',
        rows: [
          {
            id: 'project-ONE',
            title: 'ONE',
            subtitle: '1 open',
            actions: [
              { title: 'Count open issues', command: 'openCount', key: 'c' },
            ],
            detail: {
              markdown: 'All of **ONE**',
              fields: [{ label: 'Open', value: '1' }],
            },
          },
        ],
      },
    ],
  }),
  issues: { 'ONE-1': MockIssue({ key: 'ONE-1', summary: 'Fix login' }) },
};

it('draws a view’s issue as My work’s row and a plain row as its own, searchable', async () => {
  globalThis.fakeBridge.onCommand('plugins.view', () => viewData);
  const { user } = renderApp(<PluginViewPageContainer view={view} />);
  expect(await screen.findByTestId('plugin-view-bar')).toBeInTheDocument();
  expect(screen.getAllByTestId('issues-view-header')[0]).toHaveTextContent(
    'Follow-ups',
  );
  expect(screen.getByTestId('plugin-view-count')).toHaveTextContent('2');

  await user.type(screen.getByTestId('plugin-view-search'), 'login');
  expect(screen.getByTestId('plugin-view-count')).toHaveTextContent('1 of 2');
  await user.clear(screen.getByTestId('plugin-view-search'));
  await user.type(screen.getByTestId('plugin-view-search'), 'zzz');
  expect(screen.getByText('Nothing matches')).toBeInTheDocument();
});

it('shows the selected row’s detail in the right panel', async () => {
  globalThis.fakeBridge.onCommand('plugins.view', () => viewData);
  renderApp(<PluginViewPanelContainer view={view} />);
  act(() =>
    setIssueCursor({ view: `plugin-view:${view}`, key: 'row:project-ONE' }),
  );
  const detail = await screen.findByTestId('plugin-detail');
  expect(within(detail).getByTestId('plugin-detail-title')).toHaveTextContent(
    'ONE',
  );
  expect(detail).toHaveTextContent('All of ONE');
  expect(within(detail).getByTestId('plugin-detail-fields')).toHaveTextContent(
    'Open',
  );
});

it('runs a plain row’s action from its key, with the row as its context', async () => {
  const bridge = globalThis.fakeBridge;
  bridge.onCommand('plugins.view', () => viewData);
  bridge.onCommand('plugins.run', () => null);
  const { user } = renderApp(<PluginViewPageContainer view={view} />);
  const row = await screen.findByTestId('plugin-view-row');
  expect(row).toHaveTextContent('1 open');
  expect(document.querySelector('[data-testid="issue-row"]')).toHaveAttribute(
    'data-issue-key',
    'ONE-1',
  );
  await user.click(row);
  await user.keyboard('{Alt>}c{/Alt}');
  await waitFor(() =>
    expect(
      bridge.calls.filter((call) => call.name === 'plugins.run').at(-1),
    ).toMatchObject({
      name: 'plugins.run',
      params: {
        command: 'issue-tools.openCount',
        context: { view, row: 'project-ONE', keys: [] },
      },
    }),
  );
});

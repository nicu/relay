import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DocSources } from '../../../shared/docs/reads';
import { MockIssueDetails } from '../../../test/mocks/issue-models.mock';
import {
  MockIssue,
  MockIssueRef,
  MockIssueWebLink,
} from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import { IssueDocsContainer } from '../IssueDocsContainer';
import { MenuHostContainer } from '../MenuHostContainer';

beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const SPEC = 'https://docs.example.com/spec';
const CSV = 'https://docs.example.com/csv';
const HANDBOOK = 'https://docs.example.com/handbook';
const FOUND = 'https://docs.example.com/found';
const FETCHED = Date.parse('2026-11-03T10:00:00Z');

const ISSUE = MockIssueDetails({
  issue: MockIssue({
    key: 'NW-112',
    projectKey: 'NW',
    type: 'Story',
    epic: MockIssueRef({ key: 'NW-100' }),
  }),
  links: [
    MockIssueWebLink({
      id: 'jira:2',
      url: CSV,
      title: 'CSV',
      host: 'docs.example.com',
      source: 'jira',
    }),
    MockIssueWebLink({
      id: `text:${FOUND}`,
      url: FOUND,
      title: 'Found',
      host: 'docs.example.com',
      source: 'text',
    }),
  ],
  attachments: [],
});
const EPIC = MockIssueDetails({
  issue: MockIssue({ key: 'NW-100', projectKey: 'NW', type: 'Epic' }),
  links: [
    MockIssueWebLink({
      id: 'local:1',
      url: SPEC,
      title: 'Spec',
      host: 'docs.example.com',
      source: 'local',
    }),
  ],
  attachments: [],
});
const SOURCES: DocSources = {
  projectDocs: [
    { id: 'p1', project: 'NW', url: HANDBOOK, title: 'Handbook', createdAt: 0 },
  ],
  snapshots: [
    {
      url: CSV,
      status: 'ok',
      triedAt: FETCHED,
      error: null,
      title: 'Price list CSV format',
      fetchedAt: FETCHED,
      versions: 1,
    },
    {
      url: SPEC,
      status: 'failed',
      triedAt: FETCHED,
      error: 'The site answered 503.',
      title: null,
      fetchedAt: null,
      versions: 0,
    },
  ],
};

beforeEach(() => {
  const bridge = globalThis.fakeBridge;
  bridge.answer('issueDetails', ({ key }: { key: string }) =>
    key === 'NW-100' ? EPIC : ISSUE,
  );
  bridge.answer('docSources', SOURCES);
});

async function section() {
  renderApp(
    <>
      <IssueDocsContainer issueKey="NW-112" data={ISSUE} />
      <MenuHostContainer />
    </>,
  );
  const root = await screen.findByTestId('issue-docs');
  await waitFor(() =>
    expect(within(root).getAllByTestId('link-row')).toHaveLength(4),
  );
  return root;
}

const commands = (name: string) =>
  globalThis.fakeBridge.calls.filter(
    (call) => call.kind === 'command' && call.name === name,
  );

describe('an issue’s Docs', () => {
  it('lists its docs, then its epic’s and project’s, then links found in its text', async () => {
    const root = await section();
    expect(within(root).getByTestId('issue-docs-count')).toHaveTextContent('3');
    expect(
      within(root)
        .getAllByTestId('related-group')
        .map((group) => group.getAttribute('data-group')),
    ).toEqual(['Attached', 'Inherited', 'Found in text']);
    const rows = within(root).getAllByTestId('link-row');
    expect(rows[0]).toHaveTextContent('Price list CSV format');
    expect(rows[0]).toHaveTextContent('This issue · Fetched');
    expect(rows[1]).toHaveTextContent('Epic NW-100 · Couldn’t fetch');
    expect(rows[2]).toHaveTextContent('Project NW · Not fetched');
  });

  it('makes a link found in the text a doc with one click', async () => {
    const root = await section();
    const found = within(root).getAllByTestId('link-row')[3];
    const add = within(found).getByRole('button', { name: /Add/ });
    fireEvent.mouseDown(add);
    fireEvent.click(add);
    await waitFor(() =>
      expect(commands('docs.add')).toEqual([
        expect.objectContaining({
          params: { url: FOUND, scope: { kind: 'issue', key: 'NW-112' } },
        }),
      ]),
    );
  });

  it('adds a doc to the project from its field, and refreshes them all', async () => {
    const root = await section();
    fireEvent.click(within(root).getByTestId('issue-docs-add-to-project'));
    const field = screen.getByLabelText('Project doc to add');
    fireEvent.change(field, { target: { value: 'docs.example.com/new' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() =>
      expect(commands('docs.add')).toEqual([
        expect.objectContaining({
          params: {
            url: 'docs.example.com/new',
            scope: { kind: 'project', key: 'NW' },
          },
        }),
      ]),
    );
    fireEvent.click(within(root).getByTestId('issue-docs-refresh'));
    await waitFor(() =>
      expect(commands('docs.refresh')).toEqual([
        expect.objectContaining({ params: { key: 'NW-112' } }),
      ]),
    );
  });

  it('opens a doc in the browser', async () => {
    const root = await section();
    fireEvent.mouseDown(within(root).getAllByTestId('link-row')[0]);
    await waitFor(() =>
      expect(commands('app.openExternal')).toEqual([
        expect.objectContaining({ params: { url: CSV } }),
      ]),
    );
  });
});

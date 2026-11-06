import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LINK_TYPES } from '../../../shared/issue-relations';
import type { IssueWebLink } from '../../../shared/data/models';
import type { IssueCode } from '../../../shared/knowledge/api';
import type { IssueMention } from '../../../shared/mentions';
import { renderApp } from '../../../test/render';
import { useCommandHandler } from '../../hooks/useCommands';
import { useIssueWriteCommands } from '../../hooks/useIssueWriteCommands';
import { useRailFolds } from '../../hooks/useRailFolds';
import { RailFoldsContext } from '../../primitives';
import { IssueConnectionsContainer } from '../IssueConnectionsContainer';
import { MenuHostContainer } from '../MenuHostContainer';
import { commit, ISSUE_CODE, issueRef } from './knowledgeViews';

// jsdom has no popover API; menus float in the top layer.
beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const TODO = { id: '1', name: 'To Do', category: 'new' as const };
const opened = vi.fn();

const place = (
  key: string,
  linked: boolean,
  source: IssueMention['source'] = 'description',
  at = 1,
): IssueMention => ({
  key: 'NW-1',
  source,
  sourceId: source === 'comment' ? '100' : '',
  issue: { key, summary: `${key} summary`, status: TODO, type: 'Bug' },
  label: source === 'comment' ? 'Comment by Ana Pop' : 'Description',
  excerpt: [
    { text: 'Prices from the ' },
    { text: 'NW-1', hit: true },
    { text: ' import' },
  ],
  at,
  linked,
});

/**
 * NW-1's code: a commit naming NW-1 and NW-6, which also changes 2 of its
 * files; NW-5 shares files too, but is linked.
 */
const CODE: IssueCode = {
  ...ISSUE_CODE,
  issue: issueRef({ key: 'NW-1' }),
  commits: [
    commit({
      sha: 'abc1234def',
      subject: 'NW-1 NW-6 parse',
      keys: ['NW-1', 'NW-6'],
    }),
  ],
  related: [
    {
      issue: issueRef({ key: 'NW-6', summary: 'Parser' }),
      why: ['names', 'files'],
      files: 2,
    },
    {
      issue: issueRef({ key: 'NW-5', summary: 'Rounding' }),
      why: ['files'],
      files: 2,
    },
  ],
};

/** NW-1's web links: Jira's (Linked work's), one in its text, one added here. */
const WEB_LINKS: IssueWebLink[] = [
  {
    id: 'jira:1',
    url: 'https://figma.com/file/a',
    title: 'Design',
    host: 'figma.com',
    source: 'jira',
  },
  {
    id: 'text:https://docs.example.com/spec',
    url: 'https://docs.example.com/spec',
    title: 'Spec',
    host: 'docs.example.com',
    source: 'text',
  },
  {
    id: 'local:1',
    url: 'https://slack.com/archives/C1',
    title: 'Thread',
    host: 'slack.com',
    source: 'local',
  },
];

/** What a window mounts: the issue write commands, menus, and opening. */
function Window({ children }: { children?: React.ReactNode }) {
  useIssueWriteCommands();
  useCommandHandler('issue.open', ({ key }) => opened(key));
  return (
    <>
      {children}
      <MenuHostContainer />
    </>
  );
}

/** A rail's folds, as the issue rail gives them. */
function Folding({ children }: { children: React.ReactNode }) {
  return (
    <RailFoldsContext.Provider value={useRailFolds()}>
      {children}
    </RailFoldsContext.Provider>
  );
}

const linkCalls = () =>
  globalThis.fakeBridge.calls.filter(
    (call) => call.kind === 'command' && call.name === 'issue.linkMention',
  );

beforeEach(() => {
  opened.mockReset();
  localStorage.clear();
  const bridge = globalThis.fakeBridge;
  bridge.answer('issueMentions', [
    place('NW-3', false, 'description', 5),
    place('NW-3', false, 'comment', 5),
    place('NW-4', true, 'description', 2),
    {
      ...place('NW-9', true, 'commit'),
      issue: undefined,
      label: 'NW-1 Parse columns',
    },
  ]);
  bridge.answer('knowledgeIssueCode', CODE);
  bridge.answer('issueFields', { linkTypes: DEFAULT_LINK_TYPES } as never);
});

async function section() {
  renderApp(
    <Window>
      <IssueConnectionsContainer
        issueKey="NW-1"
        related={[
          {
            key: 'NW-5',
            summary: 'Rounding',
            status: TODO,
            relation: 'Blocks',
          },
        ]}
        webLinks={WEB_LINKS}
      />
    </Window>,
  );
  const found = await screen.findByTestId('issue-connections');
  await waitFor(() =>
    expect(within(found).getAllByTestId('related-row')).toHaveLength(2),
  );
  return found;
}

const issueRow = (root: HTMLElement, key: string) =>
  root.querySelector<HTMLElement>(
    `[data-testid="related-row"][data-issue-key="${key}"]`,
  )!;

const order = (root: HTMLElement) =>
  within(root)
    .getAllByTestId('related-row')
    .map((row) => row.getAttribute('data-issue-key'));

describe('an issue’s Connections', () => {
  it('lists what Jira doesn’t hold: issues named or sharing code, then links', async () => {
    const root = await section();
    expect(
      within(root).getByTestId('issue-connections-count'),
    ).toHaveTextContent('4');
    // NW-4 (a mention says it's linked) and NW-5 (Linked work's) are left
    // out; newest first.
    expect(order(root)).toEqual(['NW-6', 'NW-3']);
    expect(issueRow(root, 'NW-6')).toHaveTextContent('2 shared files');
    expect(issueRow(root, 'NW-3')).toHaveTextContent('Mentions this');
    // Then the links found in its text or added here, not Jira's.
    expect(
      within(root)
        .getAllByTestId('link-row')
        .map((row) => row.getAttribute('data-link-id')),
    ).toEqual(['text:https://docs.example.com/spec', 'local:1']);
    // Where is folded under each issue.
    expect(within(root).queryByTestId('mention-row')).toBeNull();
  });

  it('shows where under an issue: the words around the key, the commits naming both', async () => {
    const root = await section();
    fireEvent.click(
      within(issueRow(root, 'NW-6')).getByTestId('related-row-fold'),
    );
    expect(await within(root).findByTestId('dev-row')).toHaveTextContent(
      'NW-1 NW-6 parse',
    );
    fireEvent.click(
      within(issueRow(root, 'NW-3')).getByTestId('related-row-fold'),
    );
    const [place] = await within(root).findAllByTestId('mention-row');
    expect(place).toHaveTextContent('Prices from the NW-1 import');
    expect(place.querySelector('strong')).toHaveTextContent('NW-1');
    // The commit naming only this issue is the Code section's.
    expect(root).not.toHaveTextContent('Parse columns');
    expect(opened).not.toHaveBeenCalled();

    fireEvent.mouseDown(place);
    expect(opened).toHaveBeenCalledWith('NW-3');
  });

  it('opens a link in the browser, and adds one', async () => {
    const root = await section();
    fireEvent.mouseDown(within(root).getAllByTestId('link-row')[0]);
    await waitFor(() =>
      expect(globalThis.fakeBridge.calls).toContainEqual(
        expect.objectContaining({
          name: 'app.openExternal',
          params: { url: 'https://docs.example.com/spec' },
        }),
      ),
    );
    fireEvent.click(within(root).getByTestId('issue-connections-add-link'));
    expect(screen.getByLabelText('Link to add')).toBeVisible();
  });

  it('links one not linked yet, without opening it', async () => {
    const root = await section();
    const link = within(issueRow(root, 'NW-3')).getByTestId('related-row-link');
    fireEvent.mouseDown(link);
    fireEvent.click(link);
    await waitFor(() =>
      expect(linkCalls()).toEqual([
        {
          kind: 'command',
          name: 'issue.linkMention',
          params: { key: 'NW-1', otherKey: 'NW-3' },
        },
      ]),
    );
    expect(opened).not.toHaveBeenCalled();
  });

  it('links as another type from the menu beside Link', async () => {
    const root = await section();
    fireEvent.click(
      within(issueRow(root, 'NW-3')).getByTestId('related-row-link-as'),
    );
    fireEvent.click(await screen.findByTestId('menu-item-blocks-nw-3'));
    await waitFor(() =>
      expect(linkCalls().at(-1)?.params).toEqual({
        key: 'NW-1',
        otherKey: 'NW-3',
        type: 'Blocks',
        side: 'outward',
      }),
    );
  });

  it('⌘K’s entry lists the issues not linked yet, and a pick links it', async () => {
    await section();
    globalThis.fakeBridge.dispatch('issue.linkMentions', { key: 'NW-1' });
    const pick = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(
        '[data-testid="menu-item-issue"][data-issue-key="NW-3"]',
      );
      expect(found).not.toBeNull();
      return found!;
    });
    expect(
      document.querySelector('[data-issue-key="NW-4"][data-testid^="menu"]'),
    ).toBeNull();
    fireEvent.click(pick);
    await waitFor(() =>
      expect(linkCalls().at(-1)?.params).toEqual({
        key: 'NW-1',
        otherKey: 'NW-3',
      }),
    );
  });

  it('is folded in the rail until opened, and stays as it was left', async () => {
    const mount = () =>
      renderApp(
        <Window>
          <Folding>
            <IssueConnectionsContainer
              issueKey="NW-1"
              related={[]}
              webLinks={[]}
            />
          </Folding>
        </Window>,
      );
    const first = mount();
    const folded = await screen.findByTestId('issue-connections');
    expect(folded).toHaveAttribute('data-folded');
    expect(within(folded).queryByTestId('related-row')).toBeNull();

    fireEvent.click(within(folded).getByTestId('issue-connections-fold'));
    await waitFor(() =>
      expect(within(folded).getAllByTestId('related-row')).toHaveLength(3),
    );
    first.unmount();

    mount();
    const open = await screen.findByTestId('issue-connections');
    expect(open).not.toHaveAttribute('data-folded');
  });
});

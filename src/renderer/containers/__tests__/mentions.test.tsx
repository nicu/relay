import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LINK_TYPES } from '../../../shared/issue-relations';
import type { IssueMention } from '../../../shared/mentions';
import { renderApp } from '../../../test/render';
import { useCommandHandler } from '../../hooks/useCommands';
import { useIssueWriteCommands } from '../../hooks/useIssueWriteCommands';
import { IssueMentionsContainer } from '../IssueMentionsContainer';
import { MenuHostContainer } from '../MenuHostContainer';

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
  linked,
});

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

const linkCalls = () =>
  globalThis.fakeBridge.calls.filter(
    (call) => call.kind === 'command' && call.name === 'issue.linkMention',
  );

beforeEach(() => {
  opened.mockReset();
  const bridge = globalThis.fakeBridge;
  bridge.answer('issueMentions', [
    place('NW-3', false),
    place('NW-3', false, 'comment'),
    place('NW-4', true),
    {
      ...place('NW-9', true, 'commit'),
      issue: undefined,
      label: 'NW-1 Parse columns',
    },
  ]);
  bridge.answer('issueFields', { linkTypes: DEFAULT_LINK_TYPES } as never);
});

async function section() {
  renderApp(
    <Window>
      <IssueMentionsContainer issueKey="NW-1" />
    </Window>,
  );
  const found = await screen.findByTestId('issue-mentions');
  await waitFor(() =>
    expect(within(found).getAllByTestId('mention-row')).toHaveLength(3),
  );
  return found;
}

const mentioner = (root: HTMLElement, key: string) =>
  root.querySelector<HTMLElement>(
    `[data-testid="related-row"][data-issue-key="${key}"]`,
  )!;

describe('an issue’s Mentioned in', () => {
  it('lists each issue naming it, then where, the key in bold', async () => {
    const root = await section();
    expect(within(root).getByTestId('issue-mentions-count')).toHaveTextContent(
      '2',
    );
    expect(mentioner(root, 'NW-3')).toHaveTextContent('Not linked');
    expect(mentioner(root, 'NW-4')).toHaveTextContent('Linked');
    const [first] = within(root).getAllByTestId('mention-row');
    expect(first).toHaveTextContent('Prices from the NW-1 import');
    expect(first.querySelector('strong')).toHaveTextContent('NW-1');
    // The commit is the Code section's.
    expect(root).not.toHaveTextContent('Parse columns');
    expect(within(root).getByTestId('issue-mentions-hint')).toBeVisible();
  });

  it('links one not linked yet, without opening it', async () => {
    const root = await section();
    expect(
      within(mentioner(root, 'NW-4')).queryByTestId('related-row-link'),
    ).toBeNull();
    const link = within(mentioner(root, 'NW-3')).getByTestId(
      'related-row-link',
    );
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
      within(mentioner(root, 'NW-3')).getByTestId('related-row-link-as'),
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

  it('opens the issue a place is in', async () => {
    const root = await section();
    fireEvent.mouseDown(within(root).getAllByTestId('mention-row')[1]);
    expect(opened).toHaveBeenCalledWith('NW-3');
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
});

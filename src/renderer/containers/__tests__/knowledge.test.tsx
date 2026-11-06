import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '../../../test/render';
import { runCommand, useCommandHandler } from '../../hooks/useCommands';
import { useKnowledgeCommands } from '../../hooks/useKnowledgeCommands';
import { CommandPaletteContainer } from '../CommandPaletteContainer';
import { IssueCodeContainer } from '../IssueCodeContainer';
import { IssueConnectionsContainer } from '../IssueConnectionsContainer';
import { MenuHostContainer } from '../MenuHostContainer';
import {
  INDEXED,
  ISSUE_CODE,
  REDIRECT_HISTORY,
  TIMEOUT_SEARCH,
} from './knowledgeViews';

// jsdom has no popover API; menus float in the top layer.
beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const opened = vi.fn();

/** What a window mounts for product knowledge: its commands and menus. */
function Window({ children }: { children?: React.ReactNode }) {
  useKnowledgeCommands();
  useCommandHandler('issue.open', ({ key }) => opened(key));
  return (
    <>
      {children}
      <MenuHostContainer />
    </>
  );
}

let searched: { text: string; kinds?: string[] }[] = [];

beforeEach(() => {
  opened.mockReset();
  searched = [];
  const bridge = globalThis.fakeBridge;
  bridge.setStore('knowledge.status', INDEXED);
  bridge.answer('knowledgeIssueCode', ISSUE_CODE);
  bridge.answer('issueMentions', []);
  bridge.answer('knowledgeCodeIssues', REDIRECT_HISTORY);
  bridge.answer('knowledgeSearch', ((params: {
    text: string;
    kinds?: string[];
  }) => {
    searched.push(params);
    return params.text.includes('bank')
      ? TIMEOUT_SEARCH
      : { hits: [], files: [] };
  }) as never);
  bridge.answer('searchIssues', []);
});

describe('an issue’s Code section', () => {
  it('lists its commits; the issues they tie are Connections’', async () => {
    renderApp(
      <Window>
        <IssueCodeContainer issueKey="PAY-4" />
      </Window>,
    );
    const section = await screen.findByTestId('issue-code');
    await waitFor(() =>
      expect(within(section).getAllByTestId('dev-row')).toHaveLength(1),
    );
    expect(within(section).getByTestId('issue-code-hint')).toHaveTextContent(
      'Commits whose message names PAY-4, in web.',
    );
    expect(within(section).queryByTestId('related-row')).toBeNull();
  });

  it('Connections shows why issues relate as Settings say: icons and text, icons, or text', async () => {
    const { bridge } = renderApp(
      <Window>
        <IssueConnectionsContainer
          issueKey="PAY-4"
          related={[]}
          webLinks={[]}
        />
      </Window>,
    );
    const reason = await screen.findByTestId('related-row-reason');
    expect(reason).toHaveTextContent('1 shared file');
    expect(reason.querySelector('svg')).not.toBeNull();

    const prefs = (reasonStyle: 'icons' | 'text') =>
      act(() => bridge.setPreferences({ reasonStyle }));
    prefs('icons');
    const icon = screen.getByTestId('related-row-reason');
    expect(icon).toHaveTextContent('');
    expect(icon).toHaveAttribute('title', '1 shared file');
    prefs('text');
    const text = screen.getByTestId('related-row-reason');
    expect(text).toHaveTextContent('1 shared file');
    expect(text.querySelector('svg')).toBeNull();
  });

  it('shows in the issue panel only with something to list', async () => {
    const { bridge, unmount } = renderApp(
      <Window>
        <IssueCodeContainer issueKey="PAY-4" panel />
      </Window>,
    );
    const section = await screen.findByTestId('issue-code');
    expect(within(section).getByTestId('issue-code-title')).toHaveTextContent(
      'Code',
    );
    await waitFor(() =>
      expect(within(section).getAllByTestId('dev-row')).toHaveLength(1),
    );
    unmount();

    bridge.answer('knowledgeIssueCode', {
      ...ISSUE_CODE,
      commits: [],
      files: [],
      releases: [],
      related: [],
    });
    renderApp(
      <Window>
        <IssueCodeContainer issueKey="PAY-5" panel />
      </Window>,
    );
    // Read, and nothing to list: not even its heading.
    await waitFor(() =>
      expect(bridge.reads.knowledgeIssueCode).toBeGreaterThanOrEqual(2),
    );
    await act(async () => {});
    expect(screen.queryByTestId('issue-code')).toBeNull();
  });
});

describe('what changed a file', () => {
  it('says what it is, lists its issues and commits, and opens each', async () => {
    const { bridge } = renderApp(<Window />);
    const show = () =>
      act(() => {
        void runCommand('knowledge.openFile', {
          repo: 'web',
          path: 'src/3ds/redirect.ts',
        });
      });
    show();
    expect(await screen.findByTestId('file-history-summary')).toHaveTextContent(
      'redirect.ts (src/3ds/redirect.ts) in web was changed by 2 commits, naming 2 issues. Pick an issue to open it, or a commit to see it on the repository’s site.',
    );
    expect(screen.getByText('Issues that changed it · 2')).toBeInTheDocument();
    expect(screen.getByText('Commits, newest first · 2')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Retry the bank page'));
    await waitFor(() => expect(opened).toHaveBeenCalledWith('PAY-9'));

    show();
    fireEvent.click(await screen.findByText('PAY-9 retry'));
    await waitFor(() =>
      expect(bridge.calls).toContainEqual(
        expect.objectContaining({
          name: 'activity.openCommit',
          params: { repo: 'web', sha: 'f00dfeed99' },
        }),
      ),
    );
  });
});

describe('⌘K', () => {
  it('finds commits and file paths after a pause, and opens them', async () => {
    const { bridge } = renderApp(
      <Window>
        <CommandPaletteContainer />
      </Window>,
    );
    act(() => bridge.dispatch('view.focusSearch'));
    const input = await screen.findByTestId('command-palette-input');
    fireEvent.change(input, { target: { value: 'bank page' } });
    const row = await screen.findByText('a1b2c3d · web');
    expect(searched.filter((one) => one.text)).toEqual([
      { text: 'bank page', kinds: ['commit', 'doc'] },
    ]);
    expect(screen.getByText('src/3ds/redirect.ts')).toBeInTheDocument();
    fireEvent.click(row);
    await waitFor(() =>
      expect(bridge.calls).toContainEqual(
        expect.objectContaining({
          name: 'activity.openCommit',
          params: { repo: 'web', sha: 'a1b2c3d4e5' },
        }),
      ),
    );
  });
});

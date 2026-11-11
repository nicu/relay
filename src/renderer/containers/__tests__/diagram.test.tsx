import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiagramModel, DiagramSpec } from '../../../shared/code/diagram';
import type { IssueCode } from '../../../shared/knowledge/api';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { renderApp } from '../../../test/render';
import { runCommand, useCommandHandler } from '../../hooks/useCommands';
import { useDiagramOpen } from '../../hooks/useDiagramCommands';
import { useDiagramCodeBlocks } from '../../hooks/useDiagramCodeBlocks';
import { MarkdownPresenter } from '../../presenters/MarkdownPresenter';
import { DiagramPageContainer } from '../DiagramPageContainer';
import { EpicDiagramContainer } from '../EpicDiagramContainer';
import { MenuHostContainer } from '../MenuHostContainer';

beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const MODULES: DiagramModel = {
  spec: { kind: 'modules', root: 'shop' },
  title: 'Module map · shop',
  layout: 'flow',
  nodes: [
    {
      id: 'module:shop/src/data',
      kind: 'module',
      label: 'data',
      group: 'group:shop/src',
      detail: ['2 files'],
      open: { repo: 'shop', path: 'src/data/' },
    },
    {
      id: 'module:shop/src/orders',
      kind: 'module',
      label: 'orders',
      group: 'group:shop/src',
      detail: ['3 files'],
      open: { repo: 'shop', path: 'src/orders/' },
    },
  ],
  edges: [
    {
      from: 'module:shop/src/data',
      to: 'module:shop/src/orders',
      kind: 'imports',
      method: 'resolved',
      weight: 2,
      label: '2',
    },
  ],
  groups: [{ id: 'group:shop/src', label: 'src' }],
  notes: ['1 link to files outside shop not drawn.'],
};

const openedFile = vi.fn();
const shown: string[] = [];

/** A window's part for diagrams: its commands, the menu host, the page. */
function Window({ children }: { children?: React.ReactNode }) {
  useDiagramOpen((page) => shown.push(page), 'epic:PAY-1');
  useCommandHandler('knowledge.openFile', (params) => openedFile(params));
  return (
    <>
      {children}
      <MenuHostContainer />
    </>
  );
}

let asked: DiagramSpec[] = [];

beforeEach(() => {
  openedFile.mockReset();
  shown.length = 0;
  asked = [];
  const bridge = globalThis.fakeBridge;
  bridge.answer('codeDiagram', (({ spec }: { spec: DiagramSpec }) => {
    asked.push(spec);
    return spec.kind === 'modules'
      ? { ...MODULES, spec }
      : {
          ...MODULES,
          spec,
          nodes: [],
          edges: [],
          groups: [],
          notes: ['No commit naming PAY-1 or its issues changed indexed code.'],
        };
  }) as never);
  bridge.answer('codeRoutes', []);
});

describe('a diagram page', () => {
  it('draws the spec’s nodes, groups and edges, with what it left out', async () => {
    renderApp(
      <Window>
        <DiagramPageContainer spec={{ kind: 'modules', root: 'shop' }} />
      </Window>,
    );
    const canvas = await screen.findByTestId('diagram-canvas');
    expect(within(canvas).getAllByTestId('diagram-node')).toHaveLength(2);
    expect(within(canvas).getAllByTestId('diagram-group')).toHaveLength(1);
    expect(within(canvas).getAllByTestId('diagram-edge')).toHaveLength(1);
    expect(screen.getByTestId('diagram-title')).toHaveTextContent(
      'Module map · shop',
    );
    expect(screen.getByTestId('diagram-summary')).toHaveTextContent(
      '2 nodes · depth 2',
    );
    expect(screen.getByTestId('diagram-note')).toHaveTextContent(
      '1 link to files outside shop not drawn.',
    );
    expect(asked).toEqual([{ kind: 'modules', root: 'shop' }]);
  });

  it('opens a folder’s history menu from its node, by click or ↵', async () => {
    renderApp(
      <Window>
        <DiagramPageContainer spec={{ kind: 'modules', root: 'shop' }} />
      </Window>,
    );
    const nodes = await screen.findAllByTestId('diagram-node');
    fireEvent.click(nodes[0]);
    expect(openedFile).toHaveBeenCalledWith({
      repo: 'shop',
      path: 'src/data/',
    });
    fireEvent.keyDown(nodes[1], { key: 'Enter' });
    expect(openedFile).toHaveBeenLastCalledWith({
      repo: 'shop',
      path: 'src/orders/',
    });
  });

  it('steps deeper and shallower, and lays knowledge over it, as new pages', async () => {
    renderApp(
      <Window>
        <DiagramPageContainer spec={{ kind: 'modules', root: 'shop' }} />
      </Window>,
    );
    await screen.findByTestId('diagram-canvas');
    fireEvent.click(screen.getByTestId('diagram-deeper'));
    fireEvent.click(screen.getByTestId('diagram-shallower'));
    fireEvent.click(screen.getByTestId('diagram-overlays'));
    // The shortcut runs the same command.
    act(() => void runCommand('diagram.deeper', undefined));
    expect(shown).toEqual([
      'diagram:{"kind":"modules","root":"shop","depth":3}',
      'diagram:{"kind":"modules","root":"shop","depth":1}',
      'diagram:{"kind":"modules","root":"shop","overlays":["commits","issues"]}',
      'diagram:{"kind":"modules","root":"shop","depth":3}',
    ]);
  });

  it('copies itself as Mermaid', async () => {
    const { bridge } = renderApp(
      <Window>
        <DiagramPageContainer spec={{ kind: 'modules', root: 'shop' }} />
      </Window>,
    );
    await screen.findByTestId('diagram-canvas');
    fireEvent.click(screen.getByTestId('diagram-copy-mermaid'));
    await waitFor(() =>
      expect(bridge.calls).toContainEqual(
        expect.objectContaining({
          name: 'app.copyText',
          params: {
            text: expect.stringContaining('subgraph g1["src"]'),
          },
        }),
      ),
    );
  });

  it('says why there is nothing to draw', async () => {
    renderApp(
      <Window>
        <DiagramPageContainer spec={{ kind: 'epic', root: 'PAY-1' }} />
      </Window>,
    );
    expect(await screen.findByTestId('diagram-empty')).toHaveTextContent(
      'No commit naming PAY-1 or its issues changed indexed code.',
    );
    expect(screen.queryByTestId('diagram-copy-mermaid')).toBeNull();
  });
});

describe('Diagram…', () => {
  it('offers the shown epic’s code, the services and each repository’s maps', async () => {
    const { bridge } = renderApp(<Window />);
    bridge.setStore('app.preferences', {
      ...DEFAULT_PREFERENCES,
      repositories: [{ id: 'r1', name: 'shop', path: '/code/shop' }],
    } as never);
    act(() => void runCommand('diagram.open', undefined));
    fireEvent.click(await screen.findByText('Code of PAY-1'));
    expect(shown).toEqual(['diagram:{"kind":"epic","root":"PAY-1"}']);
    act(() => void runCommand('diagram.open', undefined));
    expect(await screen.findByText('Services')).toBeInTheDocument();
    expect(screen.getByText('Module map · shop')).toBeInTheDocument();
    expect(screen.getByText('Route catalogue · shop')).toBeInTheDocument();
  });
});

describe('an epic’s rail', () => {
  it('has a Diagram entry once its commits changed files still there', async () => {
    const bridge = globalThis.fakeBridge;
    bridge.answer('knowledgeIssueCode', {
      files: [
        {
          repo: 'shop',
          path: 'src/a.ts',
          commits: 2,
          lastAt: 1,
          current: true,
          issues: 1,
        },
        {
          repo: 'shop',
          path: 'src/gone.ts',
          commits: 1,
          lastAt: 1,
          current: false,
          issues: 1,
        },
      ],
    } as unknown as IssueCode);
    const opened: unknown[] = [];
    function Rail() {
      useCommandHandler('diagram.open', (params) => opened.push(params));
      return <EpicDiagramContainer issueKey="PAY-1" />;
    }
    renderApp(<Rail />);
    const row = await screen.findByTestId('diagram-row');
    expect(row).toHaveTextContent('Code diagram');
    expect(row).toHaveTextContent('1 file');
    fireEvent.mouseDown(row, { button: 0 });
    await waitFor(() =>
      expect(opened).toEqual([{ spec: { kind: 'epic', root: 'PAY-1' } }]),
    );
  });
});

describe('a diagram in an answer', () => {
  it('opens its page from Open diagram; other Mermaid stays code', async () => {
    const opened: unknown[] = [];
    const answer = [
      'The 3DS code:',
      '```mermaid',
      '%% Code about · 3ds: generated by Relay from the code index',
      '%% relay-diagram {"kind":"topic","root":"3ds"}',
      'flowchart TB',
      '  n1 --> n2',
      '```',
      '```mermaid',
      'flowchart TB',
      '  a --> b',
      '```',
    ].join('\n');
    function Answer() {
      useCommandHandler('diagram.open', (params) => opened.push(params));
      return (
        <MarkdownPresenter
          text={answer}
          linkFor={() => ({ href: '#', onOpen: () => {} }) as never}
          onOpenUrl={() => {}}
          renderCodeBlock={useDiagramCodeBlocks()}
        />
      );
    }
    renderApp(<Answer />);
    const open = await screen.findAllByTestId('chat-diagram-open');
    expect(open).toHaveLength(1);
    expect(screen.getByText(/a --> b/)).toBeInTheDocument();
    fireEvent.click(open[0]);
    await waitFor(() =>
      expect(opened).toEqual([{ spec: { kind: 'topic', root: '3ds' } }]),
    );
  });
});

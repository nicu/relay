import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuestionReading } from '../../../shared/knowledge/api';
import { KNOWLEDGE_IDLE } from '../../../shared/knowledge/api';
import type { CorrectionBody } from '../../../shared/knowledge/types';
import { productView } from '../../../shared/pages';
import { renderApp } from '../../../test/render';
import { expectEveryControlHasTestId } from '../../../test/testIds';
import { resetProductPage } from '../../hooks/productPage';
import { runCommand, useCommandHandler } from '../../hooks/useCommands';
import { useProductCommands } from '../../hooks/useProductCommands';
import { CommandPaletteContainer } from '../CommandPaletteContainer';
import { EvidencePanelContainer } from '../EvidencePanelContainer';
import { MenuHostContainer } from '../MenuHostContainer';
import { ProductPageContainer } from '../ProductPageContainer';
import {
  BRANDS,
  CONCEPTS,
  INDEXED,
  NOTHING,
  REFUND_CONFLICT,
  ROLLOUT,
  THREEDS_PAGE,
  TIMEOUT_EVIDENCE,
  TRAVEL,
} from './productViews';

// jsdom has no popover API; menus and dialogs float in the top layer.
beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const opened = vi.fn();

/** The Product page as a window shows it: its side panel and menus too. */
function Product({ page }: { page: string }) {
  useProductCommands({ activeId: page, go: () => undefined });
  useCommandHandler('issue.open', ({ key }) => opened(key));
  const view = productView(page);
  return (
    <>
      {view && <ProductPageContainer view={view} />}
      <EvidencePanelContainer />
      <MenuHostContainer />
    </>
  );
}

const ANSWERS = [BRANDS, ROLLOUT, TRAVEL, NOTHING];
let asked: { question: string; reading?: QuestionReading }[] = [];

beforeEach(() => {
  resetProductPage();
  opened.mockReset();
  asked = [];
  const bridge = globalThis.fakeBridge;
  bridge.setStore('knowledge.status', INDEXED);
  bridge.answer('knowledgeConcepts', ((params: { all?: boolean }) =>
    params.all
      ? CONCEPTS
      : CONCEPTS.filter((one) => one.state !== 'rejected')) as never);
  bridge.answer('knowledgeAsk', ((params: {
    question: string;
    reading?: QuestionReading;
  }) => {
    asked.push(params);
    const answer =
      ANSWERS.find((one) => one.question === params.question) ?? NOTHING;
    return params.reading ? { ...answer, reading: params.reading } : answer;
  }) as never);
  bridge.answer('knowledgeEvidence', TIMEOUT_EVIDENCE);
  bridge.answer('knowledgeConcept', THREEDS_PAGE);
  bridge.answer('knowledgeHistory', {
    groups: [
      {
        label: '2.3.0',
        release: { name: '2.3.0', date: '2026-09-18', released: true },
        changes: [
          {
            kind: 'changed',
            text: 'The bank page times out after 20 s.',
            before: 'The bank page times out after 30 s.',
            statementId: 'statement:timeout',
            source: { kind: 'issue', label: 'PAY-4', issueKey: 'PAY-4' },
          },
        ],
      },
    ],
  });
  bridge.answer('knowledgeDiscussed', []);
  bridge.answer('knowledgeConflicts', [REFUND_CONFLICT]);
  bridge.answer('issueDetails', null as never);
  bridge.answer('searchIssues', []);
});

const mutations = () =>
  globalThis.fakeBridge.calls
    .filter((call) => call.name === 'knowledgeCorrect')
    .map((call) => (call.params as { body: CorrectionBody }).body);

const alt = (element: Element, key: string, code: string) =>
  fireEvent.keyDown(element, { key, code, altKey: true });

async function ask(question: string) {
  const input = await screen.findByTestId('ask-question');
  fireEvent.change(input, { target: { value: question } });
  fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
  return input;
}

describe('Ask', () => {
  it('asks with ↵ and answers with citations and what was searched', async () => {
    const { container } = renderApp(<Product page="product" />);
    await ask(BRANDS.question);
    expect(await screen.findByTestId('answer-result')).toHaveTextContent(
      'Answered',
    );
    expect(asked[0].question).toBe(BRANDS.question);
    expect(screen.getByTestId('answer-lead')).toHaveTextContent(
      'Visa, Mastercard and Amex.',
    );
    const groups = screen
      .getAllByTestId('answer-group')
      .map((group) => group.dataset.group);
    expect(groups).toEqual(['code', 'spec']);
    expect(screen.getByTestId('answer-searched')).toHaveTextContent(
      'Searched: 2 projects · 1,240 issues · relay-web at HEAD · 3,812 passages',
    );
    expect(screen.getByTestId('answer-id')).toHaveTextContent('a7f3a91c');
    // The reading, as chips.
    const chips = screen
      .getAllByTestId('ask-reading-chip')
      .map((chip) => chip.dataset.chip);
    expect(chips).toContain('concept:concept:3ds');
    expectEveryControlHasTestId(container);
  });

  it('shows both sides when the sources disagree', async () => {
    renderApp(<Product page="product" />);
    await ask(ROLLOUT.question);
    expect(await screen.findByTestId('answer-result')).toHaveTextContent(
      'Conflicting',
    );
    const conflict = screen.getByTestId('answer-conflict');
    expect(conflict).toHaveTextContent('rolled out; still behind a flag');
    expect(conflict).toHaveTextContent("flags.isOn('checkout.newFlow')");
  });

  it('says what is planned beside what is shipped', async () => {
    renderApp(<Product page="product" />);
    await ask(TRAVEL.question);
    expect(await screen.findByTestId('answer-result')).toHaveTextContent(
      'Answered',
    );
    const planned = screen
      .getAllByTestId('answer-group')
      .find((group) => group.dataset.group === 'planned') as HTMLElement;
    expect(within(planned).getByTestId('cited-row-status')).toHaveTextContent(
      'Planned',
    );
    expect(planned).toHaveTextContent('planned for 2.5.0');
  });

  it('reads the question another way from a chip, and asks again', async () => {
    renderApp(<Product page="product" />);
    await ask(BRANDS.question);
    await screen.findByTestId('answer-result');
    const kind = screen
      .getAllByTestId('ask-reading-chip')
      .find((chip) => chip.dataset.chip === 'kind') as HTMLElement;
    fireEvent.click(kind);
    fireEvent.click(await screen.findByText('what it should do'));
    await waitFor(() => expect(asked.at(-1)?.reading?.kind).toBe('should'));
    expect(asked.at(-1)?.question).toBe(BRANDS.question);
  });

  it('opens a citation by its number, then its source with ⌥O', async () => {
    renderApp(<Product page="product" />);
    const input = await ask(BRANDS.question);
    await screen.findByTestId('answer-result');
    alt(input, '™', 'Digit2');
    expect(await screen.findByTestId('evidence-line-text')).toHaveTextContent(
      'The bank page times out after 20 s.',
    );
    expect(screen.getByTestId('evidence-passage-heading')).toHaveTextContent(
      'Acceptance criteria › 2',
    );
    expect(screen.getByTestId('evidence-superseded-note')).toHaveTextContent(
      'kept, not deleted',
    );
    alt(input, 'ø', 'KeyO');
    expect(opened).toHaveBeenCalledWith('PAY-4');
  });

  it('records an answer where there is none, undoably', async () => {
    renderApp(<Product page="product" />);
    await ask(NOTHING.question);
    expect(await screen.findByTestId('answer-result')).toHaveTextContent(
      'No evidence',
    );
    expect(screen.getByTestId('answer-closest')).toHaveTextContent(
      'Travel protection pricing',
    );
    fireEvent.click(screen.getByTestId('answer-record'));
    fireEvent.change(await screen.findByTestId('record-answer-text'), {
      target: { value: 'No: only the payment receipt.' },
    });
    fireEvent.change(screen.getByTestId('record-answer-source'), {
      target: { value: 'Sofia confirmed in Teams, Nov 4' },
    });
    fireEvent.click(screen.getByTestId('record-answer-save'));
    await waitFor(() =>
      expect(mutations()).toEqual([
        {
          kind: 'answer',
          question: NOTHING.question,
          text: 'No: only the payment receipt.',
          source: 'Sofia confirmed in Teams, Nov 4',
          concepts: ['concept:travel-protection'],
          status: 'shipped',
        },
      ]),
    );
    await waitFor(() =>
      expect(screen.queryByTestId('record-answer')).not.toBeInTheDocument(),
    );
    await act(async () => {
      await runCommand('app.undo', undefined);
    });
    expect(globalThis.fakeBridge.calls.at(-1)?.name).toBe('app.undo');
  });

  it('offers to Ask first when ⌘K is given a question', async () => {
    const { bridge } = renderApp(
      <>
        <CommandPaletteContainer />
        <Product page="product" />
      </>,
    );
    act(() => bridge.dispatch('view.focusSearch'));
    const input = await screen.findByTestId('command-palette-input');
    fireEvent.change(input, { target: { value: 'which brands use 3DS?' } });
    await waitFor(() =>
      expect(document.body.textContent).toContain(
        'Ask “which brands use 3DS?”',
      ),
    );
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(asked.map((one) => one.question)).toContain(
        'which brands use 3DS?',
      ),
    );
  });
});

describe('Concepts', () => {
  it('shows a concept as a tree row and its page, Now and History', async () => {
    const { container } = renderApp(
      <Product page="product:concept:concept:3ds" />,
    );
    expect(await screen.findByTestId('concept-header-name')).toHaveTextContent(
      '3DS',
    );
    const rows = await screen.findAllByTestId('concept-tree-row');
    expect(rows.map((row) => row.dataset.concept)).toContain('concept:3ds');
    expect(screen.getAllByTestId('statement-row')).toHaveLength(3);
    expect(screen.getByTestId('code-row-text')).toHaveTextContent(
      'REDIRECT_TIMEOUT_MS = 20000',
    );
    expectEveryControlHasTestId(container);

    const history = screen
      .getAllByRole('tab')
      .find((tab) => tab.textContent?.startsWith('History')) as HTMLElement;
    fireEvent.click(history);
    const change = await screen.findByTestId('history-change-text');
    expect(change.querySelector('del')).toHaveTextContent(
      'The bank page times out after 30 s.',
    );
    expect(change.querySelector('ins')).toHaveTextContent(
      'The bank page times out after 20 s.',
    );
  });
});

describe('Glossary', () => {
  it('accepts the focused concept with ⌥Y and goes on to the next', async () => {
    const { container } = renderApp(<Product page="product:glossary" />);
    expect(await screen.findByTestId('glossary-to-review')).toHaveTextContent(
      '2 to review',
    );
    const list = screen.getByRole('listbox', { name: 'Glossary' });
    alt(list, '¥', 'KeyY');
    await waitFor(() =>
      expect(mutations()).toEqual([
        { kind: 'concept.accept', concept: 'concept:amex' },
      ]),
    );
    alt(list, '˜', 'KeyN');
    await waitFor(() =>
      expect(mutations().at(-1)).toEqual({
        kind: 'concept.reject',
        concept: 'concept:wallets',
      }),
    );
    expectEveryControlHasTestId(container);
  });
});

describe('Conflicts', () => {
  it('confirms the focused conflict with ⌥Y, and picks a side with ⌥B', async () => {
    const { container } = renderApp(<Product page="product:conflicts" />);
    const row = await screen.findByTestId('conflict-row');
    expect(row).toHaveTextContent('14 days vs 30');
    expect(row).toHaveTextContent('REFUND_WINDOW_DAYS = 30');
    const list = screen.getByRole('listbox', { name: 'Conflicts' });
    alt(list, '¥', 'KeyY');
    await waitFor(() =>
      expect(mutations()).toEqual([
        {
          kind: 'conflict',
          a: REFUND_CONFLICT.a.locator,
          b: REFUND_CONFLICT.b.locator,
          decision: 'confirmed',
        },
      ]),
    );
    alt(list, '∫', 'KeyB');
    await waitFor(() =>
      expect(mutations().at(-1)).toMatchObject({
        decision: 'confirmed',
        right: 'b',
      }),
    );
    expectEveryControlHasTestId(container);
  });
});

describe('the Product page', () => {
  it('says what to do before anything is indexed', async () => {
    const { bridge } = renderApp(<Product page="product" />);
    act(() => bridge.setStore('knowledge.status', KNOWLEDGE_IDLE));
    fireEvent.click(await screen.findByTestId('product-first-run-sync'));
    expect(bridge.calls.map((call) => call.name)).toContain('knowledge.sync');
  });

  it('shows indexing progress with the loader', async () => {
    const { bridge } = renderApp(<Product page="product" />);
    act(() =>
      bridge.setStore('knowledge.status', {
        ...INDEXED,
        phase: 'git',
        label: 'Reading relay-web · 1,240 of 3,900 commits',
        done: 1240,
        total: 3900,
      }),
    );
    expect(await screen.findByTestId('product-status')).toHaveTextContent(
      'Reading relay-web · 1,240 of 3,900 commits',
    );
  });
});

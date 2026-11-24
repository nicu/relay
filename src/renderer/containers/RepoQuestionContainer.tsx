import { useState } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import {
  answerText,
  notFoundText,
  pickedText,
  type RepoQuestionCandidate,
} from '../../shared/conversations';
import { useConversation } from '../data/useConversations';
import {
  useLiveRows,
  useMenuButton,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { RepoQuestionPresenter } from '../presenters/RepoQuestionPresenter';
import type { RepoQuestionView } from '../view-models/repoQuestion';

/** What's ticked: some repositories, or all of them (those linked later too). */
type Pick = string[] | 'all';

/**
 * A repository question in a conversation (docs/assistant.md ›
 * Repositories): the `system` message with a `repoQuestion`, drawn as one
 * line. Several linked: tick one or more, or All, in its menu (the
 * project's last pick ticked to start), then Continue; or Answer without
 * code. None linked: Link a folder…, or without code. A skill's change not
 * found: the same menu (then Continue), Answer from Jira only, Retry.
 * Answered: `Using X · Change`. Each answer is a command; the ticks are this
 * view's own.
 */
export function RepoQuestionContainer({
  conversationId,
  messageId,
}: {
  conversationId: string;
  messageId: string;
}) {
  const detail = useConversation(conversationId).data;
  const repositories = useStore('app.preferences')?.repositories ?? [];
  const menu = useMenuButton();
  // Ticks until answered; null: the question's suggestion.
  const [ticked, setTicked] = useState<Pick | null>(null);
  // Its menu's rows as this render has them: a box ticked in it keeps it
  // open and shows the tick.
  let menuRows: () => MenuEntry[] = () => [];
  const liveRows = useLiveRows(() => menuRows());

  const question = detail?.messages.find(
    (m) => m.id === messageId,
  )?.repoQuestion;
  if (!question) return null;

  // Repositories still linked, under their current names.
  const nameOf = (id: string) => repositories.find((r) => r.id === id)?.name;
  const candidates = question.candidates.flatMap(
    (c): RepoQuestionCandidate[] => {
      const name = nameOf(c.id);
      return name ? [{ ...c, name }] : [];
    },
  );
  const suggested = candidates.filter((c) => c.suggested).map((c) => c.id);
  // Every one suggested: the last pick was All.
  const initial: Pick =
    candidates.length > 1 && suggested.length === candidates.length
      ? 'all'
      : suggested;
  const pick = ticked ?? initial;
  const selected =
    pick === 'all'
      ? candidates.map((c) => c.id)
      : pick.filter((id) => candidates.some((c) => c.id === id));

  const answerWith = (repoIds: Pick) => {
    setTicked(null);
    void runCommand('assistant.answerRepoQuestion', { messageId, repoIds });
  };
  const withoutCode = () =>
    void runCommand('assistant.answerWithoutCode', { messageId });
  const skip = () =>
    void runCommand('assistant.skipRepoQuestion', { messageId });
  const linkFolder: MenuEntry = commandEntry(
    'assistant.linkRepoForQuestion',
    () => void runCommand('assistant.linkRepoForQuestion', { messageId }),
  );

  const tickAll = () => setTicked(pick === 'all' ? [] : 'all');
  const tick = (id: string) =>
    setTicked(
      selected.includes(id)
        ? selected.filter((one) => one !== id)
        : [...selected, id],
    );
  menuRows = () =>
    question.kind !== 'missing'
      ? [
          { header: 'Repositories · pick one or more' },
          {
            label: 'All repositories',
            checked: pick === 'all',
            toggle: tickAll,
            run: tickAll,
          },
          { separator: true },
          ...candidates.map((c): MenuEntry => ({
            label: c.name,
            checked: selected.includes(c.id),
            toggle: () => tick(c.id),
            run: () => tick(c.id),
          })),
          { separator: true },
          linkFolder,
          question.kind === 'notFound'
            ? { label: 'Skip', run: skip }
            : { label: 'Answer without code', run: withoutCode },
        ]
      : [
          { header: 'Link a repository' },
          linkFolder,
          { separator: true },
          { label: 'Answer without code', run: withoutCode },
        ];
  const openMenu = () =>
    void menu.show(liveRows(), { label: 'Repositories', live: liveRows });

  const picked =
    pick === 'all'
      ? 'All repositories'
      : pickedText(selected.map((id) => nameOf(id) ?? id));
  let view: RepoQuestionView;
  if (question.answer) {
    view = {
      state: 'answered',
      answer: answerText(question, question.answer, nameOf),
    };
  } else if (question.kind === 'ambiguous') {
    view = {
      state: 'ambiguous',
      picked,
      menuOpen: menu.open,
      canContinue: selected.length > 0,
    };
  } else if (question.kind === 'notFound') {
    view = {
      state: 'notFound',
      text: notFoundText(
        question.issueKey ?? question.projectKey,
        question.searched ?? [],
      ),
      picked: selected.length > 0 ? picked : 'Choose repositories',
      menuOpen: menu.open,
      canContinue: selected.length > 0,
    };
  } else {
    view = { state: 'missing', menuOpen: menu.open };
  }

  return (
    <RepoQuestionPresenter
      view={view}
      pickRef={menu.buttonRef}
      onPick={openMenu}
      onContinue={() => answerWith(pick === 'all' ? 'all' : selected)}
      onSkip={skip}
      onWithoutCode={withoutCode}
      onRetry={() =>
        void runCommand('assistant.retryRepoQuestion', { messageId })
      }
      onChange={() => {
        setTicked(null);
        void runCommand('assistant.changeRepoAnswer', { messageId });
      }}
    />
  );
}

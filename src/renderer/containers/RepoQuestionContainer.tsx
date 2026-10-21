import { useState } from 'react';
import {
  notFoundText,
  type RepoAnswer,
  type RepoQuestion,
  type RepoQuestionCandidate,
} from '../../shared/conversations';
import { useConversation } from '../data/useConversations';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import {
  RepoQuestionPresenter,
  type RepoQuestionView,
} from '../presenters/RepoQuestionPresenter';

/** What's ticked: some repositories, or all of them (those linked later too). */
type Pick = string[] | 'all';

/**
 * A repository question in a conversation (docs/assistant.md ›
 * Repositories): the `system` message with a `repoQuestion`, drawn as one
 * line. Several linked: tick one or more, or All, in its menu (the
 * project's last pick ticked to start), then Continue; or Answer without
 * code. None linked: Link a folder…, or without code. A recipe's change not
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
  const linkFolder: MenuEntry = {
    label: 'Link a folder…',
    run: () => void runCommand('assistant.linkRepoForQuestion', { messageId }),
  };

  const openMenu = () => {
    const entries: MenuEntry[] =
      question.kind !== 'missing'
        ? [
            { header: 'Repositories · pick one or more' },
            {
              label: 'All repositories',
              checked: pick === 'all',
              run: () => setTicked(pick === 'all' ? [] : 'all'),
            },
            { separator: true },
            ...candidates.map(
              (c): MenuEntry => ({
                label: c.name,
                checked: selected.includes(c.id),
                run: () =>
                  setTicked(
                    selected.includes(c.id)
                      ? selected.filter((id) => id !== c.id)
                      : [...selected, c.id],
                  ),
              }),
            ),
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
    void menu.show(entries, { label: 'Repositories' });
  };

  const picked =
    pick === 'all'
      ? 'All repositories'
      : pickedText(selected.map((id) => nameOf(id) ?? id));
  const view: RepoQuestionView = question.answer
    ? {
        state: 'answered',
        answer: answerText(question, question.answer, nameOf),
      }
    : question.kind === 'ambiguous'
      ? {
          state: 'ambiguous',
          picked,
          menuOpen: menu.open,
          canContinue: selected.length > 0,
        }
      : question.kind === 'notFound'
        ? {
            state: 'notFound',
            text: notFoundText(
              question.issueKey ?? question.projectKey,
              question.searched ?? [],
            ),
            picked: selected.length > 0 ? picked : 'Choose repositories',
            menuOpen: menu.open,
            canContinue: selected.length > 0,
          }
        : { state: 'missing', menuOpen: menu.open };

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

/** The menu button's words: one name, `a +2`, or a prompt to choose. */
function pickedText(names: string[]): string {
  if (names.length === 0) return 'Choose…';
  return names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
}

/** An answered question's line, before its Change. */
function answerText(
  question: RepoQuestion,
  answer: RepoAnswer,
  nameOf: (id: string) => string | undefined,
): string {
  switch (answer.kind) {
    case 'repos': {
      const names = answer.repoIds.map(
        (id) =>
          nameOf(id) ??
          question.candidates.find((c) => c.id === id)?.name ??
          'a removed repository',
      );
      return `Using ${names.join(', ')}`;
    }
    case 'all':
      return 'Using all repositories';
    case 'withoutCode':
      return question.kind === 'notFound'
        ? 'Answered from Jira only'
        : 'Answered without code';
    case 'skipped':
      return question.kind === 'notFound'
        ? 'Skipped: no change found'
        : 'No repository linked';
  }
}

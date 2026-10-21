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

/**
 * A repository question in a conversation (docs/assistant.md ›
 * Repositories): the `system` message with a `repoQuestion`, drawn as one
 * line. Several repositories: tick them in its menu (with Remember for the
 * project and Answer without code), then Continue. None linked: Link… picks
 * one (suggestions first) or links a folder; Skip. A recipe's change not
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
  // Ticks and Remember until answered; null: the question's suggestion.
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [remember, setRemember] = useState(true);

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
  const selected = (
    ticked ?? candidates.filter((c) => c.suggested).map((c) => c.id)
  ).filter((id) => candidates.some((c) => c.id === id));
  const project = question.projectKey;

  const answerWith = (repoIds: string[]) => {
    setTicked(null);
    void runCommand('assistant.answerRepoQuestion', {
      messageId,
      repoIds,
      remember,
    });
  };
  const withoutCode = () =>
    void runCommand('assistant.answerWithoutCode', { messageId });
  const rememberEntry: MenuEntry = {
    label: `Remember for ${project}`,
    checked: remember,
    run: () => setRemember(!remember),
  };

  const skip = () =>
    void runCommand('assistant.skipRepoQuestion', { messageId });

  const openMenu = () => {
    const entries: MenuEntry[] =
      question.kind !== 'missing'
        ? [
            { header: 'Repositories · pick one or more' },
            ...candidates.map(
              (c): MenuEntry => ({
                label: c.name,
                meta: c.reason,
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
            rememberEntry,
            question.kind === 'notFound'
              ? { label: 'Skip', run: skip }
              : { label: 'Answer without code', run: withoutCode },
          ]
        : [
            { header: `Link a repository for ${project}` },
            ...candidates.map(
              (c): MenuEntry => ({
                label: c.name,
                meta: c.reason,
                run: () => answerWith([c.id]),
              }),
            ),
            {
              label: 'Link a folder…',
              run: () =>
                void runCommand('assistant.linkRepoForQuestion', {
                  messageId,
                }),
            },
            { separator: true },
            rememberEntry,
            { label: 'Answer without code', run: withoutCode },
          ];
    void menu.show(entries, { label: 'Repositories' });
  };

  const view: RepoQuestionView = question.answer
    ? {
        state: 'answered',
        answer: answerText(question, question.answer, nameOf),
      }
    : question.kind === 'ambiguous'
      ? {
          state: 'ambiguous',
          picked: pickedText(selected.map((id) => nameOf(id) ?? id)),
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
            picked:
              selected.length > 0
                ? pickedText(selected.map((id) => nameOf(id) ?? id))
                : 'Choose repositories',
            menuOpen: menu.open,
            canContinue: selected.length > 0,
          }
        : { state: 'missing', projectKey: project, menuOpen: menu.open };

  return (
    <RepoQuestionPresenter
      view={view}
      pickRef={menu.buttonRef}
      onPick={openMenu}
      onContinue={() => answerWith(selected)}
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
    case 'withoutCode':
      return question.kind === 'notFound'
        ? 'Answered from Jira only'
        : 'Answered without code';
    case 'skipped':
      return question.kind === 'notFound'
        ? 'Skipped: no change found'
        : `No repository for ${question.projectKey}`;
  }
}

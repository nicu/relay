import { useRef, useState } from 'react';
import {
  activeTurnOf,
  type AssistantTurn,
  type RepoChoice,
} from '../../shared/assistant';
import {
  CONTEXT_PARTS,
  type ContextPart,
  type ConversationDetail,
} from '../../shared/conversations';
import { bindingLabel } from '../../shared/keymap';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  type RichNode,
} from '../../shared/rich-text';
// Until `adfMarkdown` moves to shared (contract request): pure, no Jira calls.
import { adfMarkdown } from '../../shared/adf';
import { useMutation } from '../data/useMutation';
import { useRecipes } from '../data/useRecipes';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useDismiss } from '../hooks/useDismiss';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ConversationContextPresenter } from '../presenters/ConversationContextPresenter';
import { ConversationMessagePresenter } from '../presenters/ConversationMessagePresenter';
import { ConversationStartPresenter } from '../presenters/ConversationStartPresenter';
import { IssueThreadPresenter } from '../presenters/IssueThreadPresenter';
import { TextEditPresenter } from '../presenters/TextEditPresenter';
import {
  GhostButton,
  Popover,
  RichTextEditor,
  type MenuPoint,
} from '../primitives';
import {
  CONTEXT_LABELS,
  conversationEntries,
  recipeIcon,
  repoChoiceLabel,
  scopeLabel,
  toggleRepo,
  turnEntry,
  waitingDraft,
  type ConversationEntryView,
} from '../view/assistantShape';
import { PickerListContainer } from './PickerListContainer';
import { ThreadListContainer, type ThreadRow } from './ThreadListContainer';

/** The Repositories checklist's Auto row (repository ids are UUIDs). */
const AUTO = 'auto';

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/** Where a conversation is: an issue's (made on first use), or a general one. */
export type ConversationPlace =
  | { issueKey: string; detail: ConversationDetail | null }
  | { issueKey?: undefined; detail: ConversationDetail };

/** The conversation's turn in progress; an issue's before its row has loaded. */
export function conversationTurn(
  turns: Record<string, AssistantTurn> | undefined,
  place: ConversationPlace,
): AssistantTurn | null {
  if (place.detail) return activeTurnOf(turns, place.detail.conversation.id);
  return (
    Object.values(turns ?? {}).find(
      (turn) =>
        turn.issueKey === place.issueKey &&
        (turn.state === 'queued' || turn.state === 'running'),
    ) ?? null
  );
}

/** The conversation's id, starting the issue's when it has none yet. */
export async function ensureConversation(
  place: ConversationPlace,
): Promise<string | null> {
  if (place.detail) return place.detail.conversation.id;
  const started = await runCommand('assistant.startConversation', {
    issueKey: place.issueKey,
  });
  return started?.conversationId ?? null;
}

/**
 * A conversation with the Assistant (an issue's Assistant tab, the
 * Assistant page's panel): its context chips and Repositories picker, then
 * its messages as a thread, the turn in progress last; while empty, its
 * recipes as quick starts. Every action is a command or an undoable
 * mutation: apply (`assistant.applyDraft`), Edit (`messageDraftEdit`),
 * Regenerate, Discard (`messageDraftState`), Stop. The composer under it is
 * `ConversationComposerContainer`.
 */
export function ConversationContainer(place: ConversationPlace) {
  const { detail, issueKey } = place;
  const conversation = detail?.conversation;
  const { platform, acceleratorFor } = usePlatform();
  const recipes = useRecipes().data;
  const turns = useStore('assistant.turns');
  const turn = conversationTurn(turns, place);
  // Seconds while a turn runs; ages after.
  const now = useNow(turn ? 1000 : 60_000);
  const linkFor = useIssueLinks();
  const openMenu = useContextMenu();
  const preferences = useStore('app.preferences');
  const repositories = preferences?.repositories ?? [];
  const connection = useStore('jira.connection');
  const me =
    connection?.status === 'connected'
      ? connection.account
      : { name: 'You', avatarUrl: undefined };

  const update = useMutation('conversationUpdate');
  const editDraft = useMutation('messageDraftEdit');
  const draftState = useMutation('messageDraftState');
  const [basisOpen, setBasisOpen] = useState<ReadonlySet<string>>(new Set());
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // The draft being edited in place: its answer and the text so far.
  const [editing, setEditing] = useState<{ id: string; doc: RichNode } | null>(
    null,
  );

  const context = conversation?.context ?? CONTEXT_PARTS;
  const repos: RepoChoice = conversation?.repos ?? 'auto';
  const change = async (next: {
    context?: ContextPart[];
    repos?: RepoChoice;
  }) => {
    const id = await ensureConversation(place);
    if (id) await update.run({ id, ...next });
  };

  const togglePart = (id: string) => {
    const part = id as ContextPart;
    const on = context.includes(part);
    void change({
      context: CONTEXT_PARTS.filter((p) =>
        p === part ? !on : context.includes(p),
      ),
    });
  };

  // The Repositories checklist: a pick keeps it open, as a rule's values do.
  const [reposOpen, setReposOpen] = useState(false);
  const reposRef = useRef<HTMLButtonElement>(null);
  // It floats under the button that opened it.
  const [reposAt, setReposAt] = useState<HTMLElement | null>(null);
  const reposPop = useRef<HTMLDivElement>(null);
  useDismiss(reposOpen, [reposPop, reposRef], (reason) => {
    setReposOpen(false);
    if (reason === 'escape') reposRef.current?.focus();
  });
  const toggleRepoChoice = (id: string) =>
    void change({ repos: id === AUTO ? 'auto' : toggleRepo(repos, id) });
  const reposPopover = reposOpen && (
    <Popover
      anchor={reposAt ? { element: reposAt } : { x: 0, y: 0 }}
      label="Repositories"
      popoverRef={reposPop}
      footer={
        <GhostButton
          label="Repositories…"
          onClick={() => {
            setReposOpen(false);
            void runCommand('settings.open', {
              section: 'model',
              row: 'model.repos',
            });
          }}
        />
      }
    >
      <PickerListContainer
        label="Repositories"
        groups={[
          {
            options: [
              {
                id: AUTO,
                label: 'Auto',
                meta: 'Where the code names the issue',
                checked: repos === 'auto',
              },
            ],
          },
          {
            heading: 'Repositories',
            options: repositories.map((repo) => ({
              id: repo.id,
              label: repo.name,
              meta: repo.role,
              checked: repos !== 'auto' && repos.includes(repo.id),
            })),
          },
        ]}
        onToggle={toggleRepoChoice}
      />
    </Popover>
  );

  const scope = issueKey ? 'issue' : 'general';
  const fitting = (recipes ?? [])
    .filter((recipe) => recipe.scope === scope)
    .map((recipe) => ({
      id: recipe.id,
      name: recipe.name,
      icon: recipeIcon(recipe.icon),
    }));
  // In this conversation (an issue's is made on its first run).
  const runRecipe = (recipeId: string) =>
    void runCommand('assistant.runRecipe', {
      recipeId,
      ...(conversation ? { conversationId: conversation.id } : { issueKey }),
    });

  const messages = detail?.messages ?? [];
  const entries = conversationEntries(messages, recipes, now);
  const started = entries.length > 0 || !!turn;

  const contextBar = (
    <ConversationContextPresenter
      parts={
        issueKey
          ? CONTEXT_PARTS.map((id) => ({
              id,
              label: CONTEXT_LABELS[id],
              on: context.includes(id),
            }))
          : undefined
      }
      onTogglePart={togglePart}
      scope={issueKey ? undefined : scopeLabel(conversation?.scope)}
      repos={repoChoiceLabel(repos, repositories)}
      reposOpen={reposOpen}
      reposRef={reposRef}
      onRepos={() => {
        setReposAt(reposRef.current);
        setReposOpen((open) => !open);
      }}
      recipes={started ? fitting : undefined}
      onRecipe={runRecipe}
    />
  );

  const messageOf = (id: string) => messages.find((m) => m.id === id);
  const apply = (id: string) =>
    void runCommand('assistant.applyDraft', { messageId: id });
  const regenerate = (id: string) =>
    void runCommand('assistant.regenerate', { messageId: id });
  const discard = (id: string) =>
    void draftState.run({ id, state: 'discarded' });
  const restore = (id: string) => void draftState.run({ id, state: 'draft' });
  const startEdit = (id: string) => {
    const message = messageOf(id);
    const text = message?.draft?.text ?? message?.text ?? '';
    setEditing({ id, doc: adfToEditor(markdownAdf(text)) });
  };
  const saveEdit = () => {
    if (!editing) return;
    const text = adfMarkdown(editorToAdf(editing.doc));
    setEditing(null);
    void editDraft.run({ id: editing.id, text });
  };
  const stop = () =>
    conversation &&
    void runCommand('assistant.stop', { conversationId: conversation.id });
  const openSettings = (fix: 'model' | 'repo' | undefined) =>
    void runCommand('settings.open', {
      section: 'model',
      row: fix === 'repo' ? 'model.repos' : 'model.model',
    });

  // The shown conversation's commands (⌘K and keys), on its newest
  // waiting draft, its newest answer, or the turn in progress.
  const waiting = waitingDraft(messages);
  const lastAnswer = messages.findLast((m) => m.role === 'assistant') ?? null;
  const waitingId = waiting?.id;
  const lastId = lastAnswer?.id;
  useCommandHandler(
    'assistant.applyShownDraft',
    () => waitingId && apply(waitingId),
    !!waitingId,
  );
  useCommandHandler(
    'assistant.editShownDraft',
    () => waitingId && startEdit(waitingId),
    !!waitingId && editing?.id !== waitingId,
  );
  useCommandHandler(
    'assistant.discardShownDraft',
    () => waitingId && discard(waitingId),
    !!waitingId,
  );
  useCommandHandler(
    'assistant.regenerateShown',
    () => lastId && regenerate(lastId),
    !!lastId && !turn,
  );
  useCommandHandler(
    'assistant.stopShown',
    () => stop(),
    !!turn && !!conversation,
  );

  if (!started) {
    return (
      <>
        {contextBar}
        {reposPopover}
        <ConversationStartPresenter
          title={issueKey ? `Ask about ${issueKey}` : 'Ask the Assistant'}
          detail={
            issueKey
              ? 'The Assistant reads this issue and its code, then drafts for you to review. Nothing reaches Jira until you post or save it.'
              : 'The Assistant reads Relay’s data for this scope. Anything it would change stays a draft until you approve it.'
          }
          recipes={fitting}
          onRecipe={runRecipe}
          onEditRecipes={() => void runCommand('nav.recipes', undefined)}
        />
      </>
    );
  }

  // An answer's menu: what its buttons do, then copying its text.
  const answerMenu = (entry: ConversationEntryView, at?: MenuPoint) => {
    if (entry.kind !== 'answer') return;
    const drafting = entry.draft?.state === 'draft';
    // Keys act on the newest waiting draft and the newest answer: shown
    // only on that one.
    const shownDraft = entry.id === waitingId;
    const key = (id: Parameters<typeof acceleratorFor>[0], on: boolean) =>
      on ? acceleratorFor(id) : undefined;
    setMenuFor(entry.id);
    void openMenu(
      [
        { header: entry.recipe ?? 'Answer' },
        ...(drafting && entry.draft
          ? [
              {
                label: entry.draft.apply,
                accelerator: key('assistant.applyShownDraft', shownDraft),
                run: () => apply(entry.id),
              },
              {
                label: 'Edit',
                accelerator: key('assistant.editShownDraft', shownDraft),
                run: () => startEdit(entry.id),
              },
            ]
          : []),
        // Like its button: no second turn while one is queued or running.
        turn
          ? {
              label: 'Stop',
              accelerator: key('assistant.stopShown', true),
              run: stop,
            }
          : {
              label: 'Regenerate',
              accelerator: key(
                'assistant.regenerateShown',
                entry.id === lastId,
              ),
              run: () => regenerate(entry.id),
            },
        ...(drafting
          ? [
              {
                label: 'Discard',
                accelerator: key('assistant.discardShownDraft', shownDraft),
                run: () => discard(entry.id),
              },
            ]
          : entry.draft?.state === 'discarded'
            ? [{ label: 'Restore', run: () => restore(entry.id) }]
            : []),
        { separator: true },
        {
          label: 'Copy text',
          enabled: !entry.error,
          run: () => void runCommand('app.copyText', { text: entry.text }),
        },
      ],
      at,
    ).finally(() => setMenuFor(null));
  };

  const all = turn ? [...entries, turnEntry(turn, now)] : entries;
  const rows: ThreadRow[] = all.map((entry, index) => ({
    id: entry.id,
    menu: entry.kind === 'answer' ? (at) => answerMenu(entry, at) : undefined,
    draw: (focused) => (
      <ConversationMessagePresenter
        view={entry}
        me={me}
        focused={focused}
        separated={index > 0}
        linkFor={linkFor}
        onOpenUrl={openUrl}
        basisOpen={basisOpen.has(entry.id)}
        onToggleBasis={() =>
          setBasisOpen((open) => {
            const next = new Set(open);
            if (next.has(entry.id)) next.delete(entry.id);
            else next.add(entry.id);
            return next;
          })
        }
        editor={
          editing?.id === entry.id && (
            <TextEditPresenter
              editor={
                <RichTextEditor
                  label="Draft"
                  initial={editing.doc}
                  autoFocus
                  onChange={(doc) => setEditing({ id: entry.id, doc })}
                  onSubmit={saveEdit}
                  onCancel={() => setEditing(null)}
                />
              }
              saveShortcut={bindingLabel('Mod+Enter', platform)}
              onSave={saveEdit}
              onCancel={() => setEditing(null)}
            />
          )
        }
        menuOpen={menuFor === entry.id}
        onMenu={
          entry.kind === 'answer' ? (at) => answerMenu(entry, at) : undefined
        }
        onContextMenu={(event) => {
          event.preventDefault();
          answerMenu(entry, { x: event.clientX, y: event.clientY });
        }}
        onApply={() => apply(entry.id)}
        onEdit={() => startEdit(entry.id)}
        onRegenerate={turn ? undefined : () => regenerate(entry.id)}
        onDiscard={() => discard(entry.id)}
        onRestore={() => restore(entry.id)}
        onStop={stop}
        onOpenSettings={() =>
          openSettings(entry.kind === 'answer' ? entry.fix : undefined)
        }
      />
    ),
  }));

  return (
    <>
      {contextBar}
      {reposPopover}
      <IssueThreadPresenter
        state="ready"
        empty=""
        list={
          <ThreadListContainer
            label={
              issueKey
                ? `Assistant conversation on ${issueKey}`
                : 'Conversation'
            }
            rows={rows}
            outerScroll
          />
        }
      />
    </>
  );
}

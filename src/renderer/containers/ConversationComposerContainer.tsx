import { keyInText } from '../../shared/new-issue';
import { useEffect, useRef, useState } from 'react';
import {
  AGENT_TARGETS,
  agentLabel,
  type AgentSubject,
  type AgentTarget,
} from '../../shared/agents';
import type { Issue } from '../../shared/data/models';
import { bindingLabel } from '../../shared/keymap';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import { issueTypeKind } from '../../shared/workflow';
// Until `adfMarkdown` moves to shared (contract request): pure, no Jira calls.
import { adfMarkdown } from '../../shared/adf';
import {
  canRunCommand,
  runCommand,
  useCommandHandler,
} from '../hooks/useCommands';
import { useOpenInAgent } from '../hooks/useOpenInAgent';
import { useComposerDraft } from '../hooks/useComposerDraft';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import { useIssueCandidates } from '../hooks/useIssueCandidates';
import { useMentions } from '../hooks/useMentions';
import {
  newChatSubject,
  startNewChat,
  useNewChatScope,
} from '../hooks/useNewChatScope';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ConversationComposerPresenter } from '../presenters/ConversationComposerPresenter';
import {
  caretAnchor,
  RichTextEditor,
  ScopeChip,
  Text,
  type MenuPoint,
  type RichTextEditorHandle,
} from '../primitives';
import type { NewChatAbout } from '../view/assistantPageShape';
import {
  conversationTurn,
  type ConversationPlace,
} from './ConversationContainer';

/** What the box's keys do, under what's written. */
const HINT = '/ recipes · @ people · # issues';

/**
 * The Assistant's ask box, the same wherever the chat sits (the side
 * panel, the Assistant page's chat and its new chat). Asking sends a
 * follow-up (`assistant.send`); an issue's first question starts its
 * conversation, and a new chat's starts a general one with its scope
 * (`assistant.startConversation`, `startNewChat`), then `onStarted` has
 * its id. `/` alone opens the chat's recipes (`assistant.recipes`, handled
 * by `useAssistantRecipes` where the chat is); `@` mentions someone (the
 * editor's own list, as in a comment); `#` an issue (recent and My
 * work's, or any stored one by search): its key written in the question,
 * or, in a new chat, what the chat is about (its `ScopeChip` in the row,
 * and `Uses linked repositories when needed`). While a turn is in progress
 * its Ask is `Stop · Esc` (`assistant.stop`). Ask's ⌄ sends to an outside
 * AI app instead (preference `composerSendTo`): what's written and the
 * chat's subject go there through `agents.open`, and nothing is added to
 * the chat (docs/open-in-apps.md). Handles
 * `assistant.editQuestion`: a question's words back in the box. What's
 * typed is kept per conversation while it's shown.
 */
export function ConversationComposerContainer({
  onStarted,
  autoFocus,
  ...place
}: ConversationPlace & {
  onStarted?: (conversationId: string) => void;
  /** Focus the box when it mounts (a chat just started from it). */
  autoFocus?: boolean;
}) {
  const { platform } = usePlatform();
  const turns = useStore('assistant.turns');
  // A chat in view: have the model loaded before the question comes.
  useEffect(() => {
    void runCommand('assistant.warmUp', undefined);
  }, []);
  const prefs = useStore('app.preferences');
  const hasRepos = (prefs?.repositories.length ?? 0) > 0;
  const openMenu = useContextMenu();
  const candidates = useIssueCandidates();
  const mentions = useMentions();
  const [{ about }, setScope] = useNewChatScope();
  const id = place.detail?.conversation.id;
  // A general chat about this, not made yet (a rule's, beside it).
  const scope =
    !place.detail && !place.issueKey && 'scope' in place
      ? place.scope
      : undefined;
  // A chat not started yet, about nothing but what `#` picks.
  const newChat = !place.detail && !place.issueKey && !scope;
  const turn = conversationTurn(turns, place);
  // An issue's box stays the same once its conversation starts.
  const owner =
    place.issueKey ?? id ?? (scope ? `scope:${JSON.stringify(scope)}` : '');
  const [draft, setDraft] = useComposerDraft(owner);
  const editor = useRef<RichTextEditorHandle>(null);
  const adf = draft ? editorToAdf(draft) : null;
  const empty = !adf || isEmptyAdf(adf);
  const text = adf && !empty ? adfMarkdown(adf) : '';

  /** Replaces what's written (Markdown), the caret at its end. */
  const write = (markdown: string) => {
    const doc = adfToEditor(markdown ? markdownAdf(markdown) : null);
    editor.current?.setContent(doc);
    setDraft(doc);
    editor.current?.focus();
  };

  const started = (made: string | undefined) => {
    if (made) onStarted?.(made);
  };
  // Where Ask sends: the Assistant, or an outside app with the chat's
  // subject (docs/open-in-apps.md).
  const sendTo = prefs?.composerSendTo ?? 'assistant';
  const [sendMenuOpen, setSendMenuOpen] = useState(false);
  const openInAgent = useOpenInAgent();
  const conversation = place.detail?.conversation;
  const subjectParams = (): AgentSubject => {
    const issueKey = conversation?.issueKey ?? place.issueKey;
    if (issueKey) return { issueKey };
    const chatScope = conversation?.scope ?? scope;
    if (chatScope) return { scope: chatScope };
    return newChat ? newChatSubject() : {};
  };
  useCommandHandler('assistant.openChatInAgent', ({ target }) => {
    void openInAgent(
      { target, conversationId: id, ...subjectParams() },
      id ? undefined : started,
    );
  });
  const pickSendTo = (at: MenuPoint) => {
    const choose = (value: AgentTarget | 'assistant') =>
      void runCommand('settings.set', { key: 'composerSendTo', value });
    setSendMenuOpen(true);
    void openMenu(
      [
        { header: 'Ask in' },
        {
          label: 'Relay Assistant',
          checked: sendTo === 'assistant',
          run: () => choose('assistant'),
        },
        { separator: true },
        ...AGENT_TARGETS.map((info) => ({
          label: info.label,
          checked: sendTo === info.target,
          run: () => choose(info.target),
        })),
      ],
      at,
      { label: 'Ask in' },
    ).finally(() => setSendMenuOpen(false));
  };

  const ask = () => {
    if (empty) return;
    setDraft(null);
    editor.current?.setContent(adfToEditor(null));
    if (sendTo !== 'assistant') {
      void openInAgent(
        { target: sendTo, text, conversationId: id, ...subjectParams() },
        id ? undefined : started,
      );
      return;
    }
    if (id) void runCommand('assistant.send', { conversationId: id, text });
    else if (place.issueKey) {
      void runCommand('assistant.startConversation', {
        issueKey: place.issueKey,
        text,
      }).then((made) => started(made?.conversationId));
    } else if (scope) {
      void runCommand('assistant.startConversation', { scope, text }).then(
        (made) => started(made?.conversationId),
      );
    } else void startNewChat({ text }).then(started);
  };
  const stop = () => {
    if (id) void runCommand('assistant.stop', { conversationId: id });
  };

  // ── #: an issue ─────────────────────────────────────────────────────
  // In a chat, its key typed where the `#` was; in a new chat, what the
  // chat is about. The menu takes focus (its field filters it), and gives
  // it back on closing.
  const pickAbout = (next: NewChatAbout) => {
    setScope({ about: next });
    editor.current?.focus();
  };
  const pickIssue = (issue: Issue) => {
    if (!newChat) {
      editor.current?.insertAtCaret(`${issue.key} `);
      return;
    }
    pickAbout({
      kind: issueTypeKind(issue.type) === 'epic' ? 'epic' : 'issue',
      key: issue.key,
    });
  };
  const issueMenu = () => {
    const label = newChat ? 'Ask about' : 'Mention an issue';
    const rows = candidates.issues.map((issue) =>
      candidates.row(
        issue,
        pickIssue,
        newChat && about.kind !== 'myWork' && about.key === issue.key,
      ),
    );
    const entries: MenuEntry[] = newChat
      ? [
          { header: label },
          {
            label: 'My work',
            checked: about.kind === 'myWork',
            run: () => pickAbout({ kind: 'myWork' }),
          },
          ...(rows.length > 0 ? [{ separator: true } as const] : []),
          ...rows,
        ]
      : [{ header: label }, ...rows];
    void openMenu(entries, caretAnchor(), {
      ...candidates.options(pickIssue),
      label,
    });
  };

  // The `/` or `#` that opens a menu isn't kept. Nothing here focuses the
  // editor (its focus lands a frame later, taking it back from the menu).
  const onChange = (doc: RichNode) => {
    const nextAdf = editorToAdf(doc);
    const next = isEmptyAdf(nextAdf) ? '' : adfMarkdown(nextAdf);
    setDraft(doc);
    // `/` typed into an empty box: the recipes, run on pick.
    if (!text && next.trim() === '/' && canRunCommand('assistant.recipes')) {
      const cleared = adfToEditor(null);
      setDraft(null);
      editor.current?.setContent(cleared);
      void runCommand('assistant.recipes', { atComposer: true });
      return;
    }
    // `#` just typed, at the start of a line or after a space.
    const before = editor.current?.textBeforeCaret() ?? '';
    if (/(^|\s)#$/.test(before) && next.length > text.length) {
      editor.current?.deleteBeforeCaret(1);
      issueMenu();
    }
  };

  // Edit on a question: its words back here, to change and ask again.
  const messages = place.detail?.messages ?? [];
  const questionOf = (messageId?: string) =>
    messageId
      ? messages.find((m) => m.id === messageId && m.role === 'user')
      : messages.findLast((m) => m.role === 'user' && !m.recipeId);
  useCommandHandler(
    'assistant.editQuestion',
    (params) => {
      const question = questionOf(params?.messageId);
      if (question) write(question.text);
    },
    !!questionOf(),
  );

  const subject =
    place.subject ??
    (place.issueKey
      ? keyInText(place.issueKey)
      : newChat && about.kind !== 'myWork'
        ? keyInText(about.key)
        : null);
  return (
    <ConversationComposerPresenter
      shortcut={bindingLabel('Mod+Enter', platform)}
      empty={empty}
      hint={HINT}
      chips={
        newChat && (
          <>
            {about.kind !== 'myWork' && (
              <ScopeChip
                on
                mono
                icon="close"
                title="Ask about My work instead"
                onClick={() => pickAbout({ kind: 'myWork' })}
              >
                {about.key}
              </ScopeChip>
            )}
            {hasRepos && (
              <Text variant="age">Uses linked repositories when needed</Text>
            )}
          </>
        )
      }
      onAsk={ask}
      sendTo={{
        app: sendTo === 'assistant' ? undefined : agentLabel(sendTo),
        menuOpen: sendMenuOpen,
        onMenu: pickSendTo,
      }}
      onStop={turn && id ? stop : undefined}
      editor={
        <RichTextEditor
          key={owner}
          label="Ask the Assistant"
          variant="composer"
          initial={draft ?? adfToEditor(null)}
          placeholder={
            subject
              ? `Ask about ${subject}…`
              : newChat
                ? 'Ask about your Jira work…'
                : 'Ask a follow-up…'
          }
          // A new chat is opened to ask something.
          autoFocus={newChat || autoFocus}
          editorRef={editor}
          {...mentions}
          onChange={onChange}
          onSubmit={ask}
          // Esc stops the Assistant while it writes (`Stop · Esc`).
          onCancel={turn && id ? stop : undefined}
        />
      }
    />
  );
}

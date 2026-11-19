// Conversations with the Assistant (docs/assistant.md › Conversations): the
// app's shell around conversation-engine.ts. Store `assistant.turns`;
// `assistant.startConversation`, `assistant.send`, `assistant.runSkill`,
// `assistant.stop`, `assistant.regenerate`, `assistant.applyDraft`, and the
// repository question's answers. Turns queue and run one at a time, each in
// its own utility process (worker.ts); what they write is stored in
// `conversations` / `conversation_messages`. Rules run skills headless
// through `assistant.runSkill` and watch `assistant.turns` for theirs
// finishing.

import path from 'node:path';
import { BrowserWindow, utilityProcess } from 'electron';
import type { TurnOrigin } from '../../shared/assistant';
import type { Topic } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import type { Mutations, RecordUndo } from '../data/mutations';
import type { Queries } from '../data/queries';
import type { McpToolset } from '../mcp/types';
import type { ProposeChanges } from './change-set-turns';
import { createConversationEngine } from './conversation-engine';
import { readyModelFile } from './builtin-models';
import { assistantRuleTools } from './rule-tools';
import { apiKeySecret } from './settings';

export interface ConversationDeps {
  queries: Queries;
  mutations: Mutations;
  /** The undo stack's `record` (features/undo.ts). */
  record: RecordUndo;
  /** Tells every window the topics changed. */
  changed: (topics: Topic[]) => void;
  /** Relay's data for general conversations: the MCP server's tools (read ones only). */
  mcpTools: McpToolset;
  /** Proposes a change-set skill's answer for review (features/change-sets.ts). */
  proposeChanges?: ProposeChanges;
}

export function registerConversations(
  context: AppContext,
  deps: ConversationDeps,
) {
  const { commands, stores, secrets } = context;
  stores.define('assistant.turns', {});

  const { queries, mcpTools } = deps;

  // The window a skill last ran from in the app, by conversation: a change
  // set its answer proposes opens for review there (`changes.review`),
  // while that window is the one in front (or none of the app's is).
  // Elsewhere nothing pops up: the sidebar's `N to review` shows it.
  const ranFrom = new Map<string, number>();
  const noteWindow = (
    conversationId: string | undefined,
    window: BrowserWindow | null,
    origin: TurnOrigin | undefined,
  ) => {
    if (!conversationId || !window) return;
    if (origin && origin.kind !== 'app') return;
    ranFrom.set(conversationId, window.id);
  };
  const proposeChanges: ProposeChanges | undefined = deps.proposeChanges
    ? (params) => {
        const result = deps.proposeChanges!(params);
        const conversationId = params.source.conversationId;
        const windowId = conversationId
          ? ranFrom.get(conversationId)
          : undefined;
        if (!result.id || windowId === undefined) return result;
        const window = BrowserWindow.fromId(windowId);
        const front = BrowserWindow.getFocusedWindow();
        if (window && !window.isDestroyed() && (!front || front === window)) {
          void commands.run('changes.review', { id: result.id }, window);
        }
        return result;
      }
    : undefined;

  const engine = createConversationEngine({
    ...deps,
    proposeChanges,
    db: context.db,
    turnsCell: {
      get: () => stores.get('assistant.turns'),
      set: (turns) => stores.set('assistant.turns', turns),
    },
    prefs: () => stores.get('app.preferences'),
    apiKey: (provider) => secrets.get(apiKeySecret(provider)) ?? undefined,
    builtinFile: (id) => readyModelFile(context, id),
    browserTabs: () => stores.get('browser.status').tabs,
    fork: () =>
      utilityProcess.fork(path.join(__dirname, 'assistant-worker.cjs'), [], {
        serviceName: 'Relay Assistant',
      }),
    ruleTools: (propose) =>
      assistantRuleTools({ commands, queries, mcpTools, propose }),
    setProjectRepos: (value) =>
      commands.run('settings.set', { key: 'projectRepos', value }),
    linkRepository: () => commands.run('assistant.addRepository', undefined),
  });
  // Its account closed: no turn or model worker outlives it.
  context.scope.add(() => engine.stop());

  const { asks, chats, drafts, generateField, questions, runner, targets } =
    engine;

  commands.handle('agents.logHandoff', (params) => chats.logHandoff(params));
  commands.handle('assistant.startConversation', (params, { window }) => {
    const started = asks.start(params);
    if (params.skillId) {
      noteWindow(started.conversationId, window, params.origin);
    }
    return started;
  });
  commands.handle('assistant.send', (params) => asks.send(params));
  commands.handle('assistant.runSkill', (params, { window }) => {
    const ran = asks.runSkill(params);
    noteWindow(ran.conversationId, window, params.origin);
    return ran;
  });
  commands.handle('assistant.regenerate', (params, { window }) => {
    const ran = asks.regenerate(params);
    const turn = stores.get('assistant.turns')[ran.turnId];
    noteWindow(turn?.conversationId, window, turn?.origin);
    return ran;
  });
  commands.handle('assistant.generateField', (params) => generateField(params));
  commands.handle('assistant.stop', ({ conversationId }) =>
    runner.stopConversation(conversationId),
  );

  commands.handle('assistant.applyDraft', (params, { window }) =>
    drafts.apply(params, !!window),
  );
  commands.handle('assistant.postAnswer', ({ messageId }, { window }) =>
    drafts.postAnswer(messageId, !!window),
  );

  commands.handle('assistant.answerRepoQuestion', ({ messageId, repoIds }) =>
    questions.answerRepos(messageId, repoIds),
  );
  commands.handle('assistant.answerWithoutCode', ({ messageId }) =>
    questions.answerWithoutCode(messageId),
  );
  commands.handle('assistant.skipRepoQuestion', ({ messageId }) =>
    questions.skip(messageId),
  );
  commands.handle('assistant.retryRepoQuestion', ({ messageId }) =>
    questions.retry(messageId),
  );
  commands.handle('assistant.linkRepoForQuestion', ({ messageId }) =>
    questions.linkAndRead(messageId),
  );
  commands.handle('assistant.changeRepoAnswer', ({ messageId }) =>
    questions.reopen(messageId),
  );

  commands.handle('assistant.answerTargetQuestion', ({ messageId, key }) => {
    targets.answer(messageId, key);
  });
  commands.handle('assistant.changeTargetAnswer', ({ messageId }) =>
    targets.reopen(messageId),
  );
}

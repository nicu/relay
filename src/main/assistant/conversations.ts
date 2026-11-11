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
import { utilityProcess } from 'electron';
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
import { CODE_INDEX_ENV } from './tools/code-index';

export interface ConversationDeps {
  queries: Queries;
  mutations: Mutations;
  /** The undo stack's `record` (features/undo.ts). */
  record: RecordUndo;
  /** Tells every window the topics changed. */
  changed: (topics: Topic[]) => void;
  /** Relay's data for general conversations: the MCP server's tools (read ones only). */
  mcpTools: McpToolset;
  /**
   * The code index's file (docs/plans/code-index.md): the worker reads it
   * read-only for the code_* tools.
   */
  codeIndexFile?: string;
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
  const engine = createConversationEngine({
    ...deps,
    db: context.db,
    turnsCell: {
      get: () => stores.get('assistant.turns'),
      set: (turns) => stores.set('assistant.turns', turns),
    },
    prefs: () => stores.get('app.preferences'),
    apiKey: (provider) => secrets.get(apiKeySecret(provider)) ?? undefined,
    builtinFile: (id) => readyModelFile(context, id),
    fork: () =>
      utilityProcess.fork(path.join(__dirname, 'assistant-worker.cjs'), [], {
        serviceName: 'Relay Assistant',
        ...(deps.codeIndexFile
          ? { env: { ...process.env, [CODE_INDEX_ENV]: deps.codeIndexFile } }
          : {}),
      }),
    ruleTools: (propose) =>
      assistantRuleTools({ commands, queries, mcpTools, propose }),
    setProjectRepos: (value) =>
      commands.run('settings.set', { key: 'projectRepos', value }),
    linkRepository: () => commands.run('assistant.addRepository', undefined),
  });

  const { asks, chats, drafts, generateField, questions, runner, targets } =
    engine;

  commands.handle('agents.logHandoff', (params) => chats.logHandoff(params));
  commands.handle('assistant.startConversation', (params) =>
    asks.start(params),
  );
  commands.handle('assistant.send', (params) => asks.send(params));
  commands.handle('assistant.runSkill', (params) => asks.runSkill(params));
  commands.handle('assistant.regenerate', (params) => asks.regenerate(params));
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

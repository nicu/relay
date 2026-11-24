// Conversations with no app around them: every part wired together, given
// the database, the queries, the worker and where preferences come from.
// conversations.ts connects it to commands and stores; a test or another
// host can run it as it stands.

import type { AssistantProvider } from '../../shared/assistant';
import type { MessageRule } from '../../shared/conversations';
import type { Topic } from '../../shared/data/topics';
import type { Preferences } from '../../shared/settings';
import type { Mutations, RecordUndo } from '../data/mutations';
import { onConversationsRemoved } from '../db/conversations';
import type { Database } from '../db/database';
import type { McpToolDef, McpToolset } from '../mcp/types';
import type { ProposeChanges } from './change-set-turns';
import { createChatLog } from './chat-log';
import { createConversationAsks } from './conversation-asks';
import { createDrafts } from './drafts';
import { createFieldAsks } from './field-asks';
import { createRepoQuestions } from './repo-questions';
import { createTargetQuestions } from './target-questions';
import { createTurnEndings } from './turn-endings';
import { createTurnPreparer, type TurnQueries } from './turn-request';
import { createTurnRunner, type TurnWorker } from './turn-runner';
import { createTurnStore, type TurnsCell } from './turn-store';
import { repositoriesOf } from '../db/repositories';

export interface ConversationEngineDeps {
  db: Database;
  queries: TurnQueries;
  mutations: Mutations;
  /** The undo stack's `record` (features/undo.ts). */
  record: RecordUndo;
  /** Tells every window the topics changed. */
  changed: (topics: Topic[]) => void;
  /** Relay's data for general conversations: the MCP server's tools. */
  mcpTools: McpToolset;
  /** Where the turns are held. */
  turnsCell: TurnsCell;
  prefs: () => Preferences;
  /** The provider's stored API key. */
  apiKey: (provider: AssistantProvider) => string | undefined;
  /** A Built-in model's checked file, once it's downloaded. */
  builtinFile?: (id: string) => string | undefined;
  /** Browser tabs on sites the extension is on for: a browser turn's room. */
  browserTabs?: () => number;
  /** Starts a turn's worker; may throw. */
  fork: () => TurnWorker;
  /** The rule tools, given how `rules_propose` reaches the running turn. */
  ruleTools: (propose: (proposal: MessageRule) => void) => McpToolDef[];
  setProjectRepos: (value: Preferences['projectRepos']) => Promise<unknown>;
  linkRepository: () => Promise<{ id: string } | null | undefined>;
  /** Proposes a change-set skill's answer for review in Inbox. */
  proposeChanges?: ProposeChanges;
}

export function createConversationEngine(deps: ConversationEngineDeps) {
  const { db, queries, changed, prefs } = deps;
  const repo = repositoriesOf(db).conversations;
  const turns = createTurnStore(deps.turnsCell);
  const chats = createChatLog({ repo, changed, prefs });
  const prepare = createTurnPreparer({
    repo,
    queries,
    mcpTools: deps.mcpTools,
    ruleTools: deps.ruleTools((proposal) => runner.propose(proposal)),
    turns,
    prefs,
    apiKey: deps.apiKey,
    builtinFile: deps.builtinFile,
    ...(deps.browserTabs ? { browserTabs: deps.browserTabs } : {}),
  });
  const runner = createTurnRunner({
    repo,
    turns,
    prefs,
    prepare,
    fork: deps.fork,
    endings: (end) =>
      createTurnEndings({
        db,
        repo,
        queries,
        chats,
        turns,
        prefs,
        end,
        proposeChanges: deps.proposeChanges,
      }),
  });
  const parts = { repo, queries, chats, turns, runner, prefs };
  const targets = createTargetQuestions(parts);
  const asks = createConversationAsks({ ...parts, targets });
  const generateField = createFieldAsks({
    ...parts,
    askSkill: asks.askSkill,
  });
  const questions = createRepoQuestions({
    ...parts,
    setProjectRepos: deps.setProjectRepos,
    linkRepository: deps.linkRepository,
  });
  const drafts = createDrafts({
    repo,
    mutations: deps.mutations,
    record: deps.record,
    changed,
  });

  const stopRemoved = onConversationsRemoved((ids) => {
    for (const id of ids) runner.stopConversation(id);
  });

  return {
    /** Its account closed: its turns and workers stop, its listener goes. */
    stop() {
      stopRemoved();
      runner.stopAll();
    },
    repo,
    turns,
    chats,
    runner,
    asks,
    generateField,
    questions,
    targets,
    drafts,
  };
}

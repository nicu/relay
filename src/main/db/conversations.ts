// Conversations with the Assistant and their messages (tables
// `conversations`, `conversation_messages`, 0022_conversations.sql; its
// `repo_question` column, 0025_repo_questions.sql). Local
// only: nothing here reaches Jira. JSON columns hold the shared shapes
// (shared/conversations.ts).

import type {
  Conversation,
  AgentHandoff,
  ConversationMessage,
} from '../../shared/conversations';
import type { DraftBasis, TurnTiming } from '../../shared/assistant';
import { transaction, type Database } from './database';

/** A conversation with every message row, to put back on undo. */
export interface ConversationSnapshot {
  conversation: Conversation;
  messages: { message: ConversationMessage; seq: number }[];
}

export interface ConversationsRepository {
  /** Every conversation, most recently updated first. */
  all(): Conversation[];
  get(id: string): Conversation | null;
  /** The issue's most recently updated conversation. */
  latestForIssue(issueKey: string): Conversation | null;
  /** Adds or replaces a conversation (messages untouched). */
  save(conversation: Conversation): void;
  /** Deletes conversations and their messages; listeners hear the ids. */
  remove(ids: string[]): void;
  /** A conversation's messages, oldest first. */
  messages(conversationId: string): ConversationMessage[];
  message(id: string): ConversationMessage | null;
  /** Appends a message at the end of its conversation. */
  addMessage(message: ConversationMessage): void;
  /** Replaces a stored message's fields (its place stays). */
  saveMessage(message: ConversationMessage): void;
  /** Deletes one message (a repository question retried). */
  removeMessage(id: string): void;
  /** Each conversation's newest handoff to an outside app. */
  lastHandoffs(): Map<string, { handoff: AgentHandoff; at: number }>;
  /** Each conversation's newest user or assistant message. */
  lastMessages(): Map<
    string,
    { role: 'user' | 'assistant'; text: string; at: number }
  >;
  /** Conversations with an answer whose draft still waits. */
  withWaitingDrafts(): Set<string>;
  /** Conversations with a user or assistant message containing `text`. */
  matchingMessages(text: string): Set<string>;
  /** Issue summaries and type names the app holds, by key. */
  issueSummaries(
    keys: string[],
  ): Map<string, { summary: string; type: string }>;
  /** The newest answers' timings (those that kept them), newest first. */
  turnTimings(limit: number): TurnTiming[];
  snapshot(ids: string[]): ConversationSnapshot[];
  /** Puts snapshots back as they were (replacing what's there now). */
  restore(snapshots: ConversationSnapshot[]): void;
}

type Listener = (ids: string[]) => void;
const removedListeners = new Set<Listener>();

/**
 * Hears conversations being deleted, from any repository instance (a
 * mutation deletes, the runner stops their turns). Returns the unsubscribe.
 */
export function onConversationsRemoved(listener: Listener): () => void {
  removedListeners.add(listener);
  return () => removedListeners.delete(listener);
}

interface ConversationRow {
  id: string;
  issue_key: string | null;
  scope: string | null;
  title: string;
  repos: string;
  context: string;
  origin: string;
  created_at: number;
  updated_at: number;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  seq: number;
  role: string;
  text: string;
  recipe_id: string | null;
  draft: string | null;
  basis: string | null;
  steps: string | null;
  tool: string | null;
  error: string | null;
  reason: string | null;
  repo_question: string | null;
  rule: string | null;
  handoff: string | null;
  created_at: number;
}

const json = <T>(text: string | null, fallback: T): T => {
  if (text === null) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
};
const optional = <T>(text: string | null): T | undefined =>
  text === null ? undefined : json<T | undefined>(text, undefined);
const stringify = (value: unknown) =>
  value === undefined ? null : JSON.stringify(value);

function toConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    ...(row.issue_key ? { issueKey: row.issue_key } : {}),
    ...(row.scope ? { scope: optional(row.scope) } : {}),
    title: row.title,
    repos: json(row.repos, 'auto'),
    context: json(row.context, []),
    origin: json(row.origin, { kind: 'app' }),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toMessage(row: MessageRow): ConversationMessage {
  const message: ConversationMessage = {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role as ConversationMessage['role'],
    text: row.text,
    createdAt: row.created_at,
  };
  if (row.recipe_id) message.recipeId = row.recipe_id;
  const draft = optional<ConversationMessage['draft']>(row.draft);
  if (draft) message.draft = draft;
  const basis = optional<ConversationMessage['basis']>(row.basis);
  if (basis) message.basis = basis;
  const steps = optional<string[]>(row.steps);
  if (steps) message.steps = steps;
  const tool = optional<ConversationMessage['tool']>(row.tool);
  if (tool) message.tool = tool;
  if (row.error) message.error = row.error;
  if (row.reason) message.reason = row.reason as ConversationMessage['reason'];
  const question = optional<ConversationMessage['repoQuestion']>(
    row.repo_question,
  );
  if (question) message.repoQuestion = question;
  const rule = optional<ConversationMessage['rule']>(row.rule);
  if (rule) message.rule = rule;
  const handoff = optional<ConversationMessage['handoff']>(row.handoff);
  if (handoff) message.handoff = handoff;
  return message;
}

/** `text` for a LIKE pattern, `%` and `_` taken literally. */
const likePattern = (text: string) =>
  `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

export function createConversationsRepository(
  db: Database,
): ConversationsRepository {
  const selectAll = db.prepare(
    'SELECT * FROM conversations ORDER BY updated_at DESC, created_at DESC',
  );
  const selectOne = db.prepare('SELECT * FROM conversations WHERE id = ?');
  const selectForIssue = db.prepare(
    'SELECT * FROM conversations WHERE issue_key = ? ORDER BY updated_at DESC LIMIT 1',
  );
  const upsert = db.prepare(
    `INSERT INTO conversations
       (id, issue_key, scope, title, repos, context, origin, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       issue_key = excluded.issue_key, scope = excluded.scope,
       title = excluded.title, repos = excluded.repos,
       context = excluded.context, origin = excluded.origin,
       created_at = excluded.created_at, updated_at = excluded.updated_at`,
  );
  const deleteOne = db.prepare('DELETE FROM conversations WHERE id = ?');
  const selectMessages = db.prepare(
    'SELECT * FROM conversation_messages WHERE conversation_id = ? ORDER BY seq',
  );
  const selectMessage = db.prepare(
    'SELECT * FROM conversation_messages WHERE id = ?',
  );
  const deleteMessage = db.prepare(
    'DELETE FROM conversation_messages WHERE id = ?',
  );
  const nextSeq = db.prepare(
    'SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM conversation_messages WHERE conversation_id = ?',
  );
  const insertMessage = db.prepare(
    `INSERT OR REPLACE INTO conversation_messages
       (id, conversation_id, seq, role, text, recipe_id, draft, basis, steps,
        tool, error, reason, repo_question, rule, handoff, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const updateMessage = db.prepare(
    `UPDATE conversation_messages SET
       role = ?, text = ?, recipe_id = ?, draft = ?, basis = ?, steps = ?,
       tool = ?, error = ?, reason = ?, repo_question = ?, rule = ?,
       handoff = ?
     WHERE id = ?`,
  );
  const selectHandoffs = db.prepare(
    `SELECT m.conversation_id, m.handoff, m.created_at
       FROM conversation_messages m
       JOIN (SELECT conversation_id, MAX(seq) AS seq
               FROM conversation_messages
              WHERE handoff IS NOT NULL
              GROUP BY conversation_id) last
         ON last.conversation_id = m.conversation_id AND last.seq = m.seq`,
  );
  const selectLast = db.prepare(
    `SELECT m.conversation_id, m.role, m.text, m.created_at
       FROM conversation_messages m
       JOIN (SELECT conversation_id, MAX(seq) AS seq
               FROM conversation_messages
              WHERE role IN ('user', 'assistant')
              GROUP BY conversation_id) last
         ON last.conversation_id = m.conversation_id AND last.seq = m.seq`,
  );
  const selectDrafts = db.prepare(
    `SELECT DISTINCT conversation_id FROM conversation_messages
      WHERE draft IS NOT NULL AND json_extract(draft, '$.state') = 'draft'`,
  );
  const selectTimings = db.prepare(
    `SELECT basis, created_at FROM conversation_messages
      WHERE role = 'assistant' AND basis IS NOT NULL
        AND json_extract(basis, '$.modelCalls') IS NOT NULL
      ORDER BY created_at DESC LIMIT ?`,
  );
  const selectMatching = db.prepare(
    `SELECT DISTINCT conversation_id FROM conversation_messages
      WHERE role IN ('user', 'assistant') AND text LIKE ? ESCAPE '\\'`,
  );
  const selectSummary = db.prepare(
    'SELECT summary, issue_type AS type FROM issues WHERE key = ?',
  );

  const writeMessage = (message: ConversationMessage, seq: number) =>
    insertMessage.run(
      message.id,
      message.conversationId,
      seq,
      message.role,
      message.text,
      message.recipeId ?? null,
      stringify(message.draft),
      stringify(message.basis),
      stringify(message.steps),
      stringify(message.tool),
      message.error ?? null,
      message.reason ?? null,
      stringify(message.repoQuestion),
      stringify(message.rule),
      stringify(message.handoff),
      message.createdAt,
    );

  const repo: ConversationsRepository = {
    all: () =>
      (selectAll.all() as unknown as ConversationRow[]).map(toConversation),
    get: (id) => {
      const row = selectOne.get(id) as ConversationRow | undefined;
      return row ? toConversation(row) : null;
    },
    latestForIssue: (issueKey) => {
      const row = selectForIssue.get(issueKey) as ConversationRow | undefined;
      return row ? toConversation(row) : null;
    },
    save: (c) => {
      upsert.run(
        c.id,
        c.issueKey ?? null,
        stringify(c.scope),
        c.title,
        JSON.stringify(c.repos),
        JSON.stringify(c.context),
        JSON.stringify(c.origin),
        c.createdAt,
        c.updatedAt,
      );
    },
    remove: (ids) => {
      if (ids.length === 0) return;
      transaction(db, () => {
        for (const id of ids) deleteOne.run(id);
      });
      for (const listener of removedListeners) listener(ids);
    },
    messages: (conversationId) =>
      (selectMessages.all(conversationId) as unknown as MessageRow[]).map(
        toMessage,
      ),
    message: (id) => {
      const row = selectMessage.get(id) as MessageRow | undefined;
      return row ? toMessage(row) : null;
    },
    addMessage: (message) => {
      const { seq } = nextSeq.get(message.conversationId) as { seq: number };
      writeMessage(message, seq);
    },
    saveMessage: (m) => {
      updateMessage.run(
        m.role,
        m.text,
        m.recipeId ?? null,
        stringify(m.draft),
        stringify(m.basis),
        stringify(m.steps),
        stringify(m.tool),
        m.error ?? null,
        m.reason ?? null,
        stringify(m.repoQuestion),
        stringify(m.rule),
        stringify(m.handoff),
        m.id,
      );
    },
    removeMessage: (id) => {
      deleteMessage.run(id);
    },
    lastHandoffs: () => {
      const rows = selectHandoffs.all() as unknown as {
        conversation_id: string;
        handoff: string;
        created_at: number;
      }[];
      return new Map(
        rows.flatMap((row) => {
          const handoff = optional<AgentHandoff>(row.handoff);
          return handoff
            ? [[row.conversation_id, { handoff, at: row.created_at }] as const]
            : [];
        }),
      );
    },
    lastMessages: () => {
      const rows = selectLast.all() as unknown as {
        conversation_id: string;
        role: 'user' | 'assistant';
        text: string;
        created_at: number;
      }[];
      return new Map(
        rows.map((row) => [
          row.conversation_id,
          { role: row.role, text: row.text, at: row.created_at },
        ]),
      );
    },
    withWaitingDrafts: () =>
      new Set(
        (selectDrafts.all() as { conversation_id: string }[]).map(
          (row) => row.conversation_id,
        ),
      ),
    matchingMessages: (text) =>
      new Set(
        (
          selectMatching.all(likePattern(text)) as { conversation_id: string }[]
        ).map((row) => row.conversation_id),
      ),
    issueSummaries: (keys) => {
      const found = new Map<string, { summary: string; type: string }>();
      for (const key of new Set(keys)) {
        const row = selectSummary.get(key) as
          | { summary: string; type: string }
          | undefined;
        if (row) found.set(key, { summary: row.summary, type: row.type });
      }
      return found;
    },
    snapshot: (ids) => {
      const snapshots: ConversationSnapshot[] = [];
      for (const id of ids) {
        const conversation = repo.get(id);
        if (!conversation) continue;
        const rows = selectMessages.all(id) as unknown as MessageRow[];
        snapshots.push({
          conversation,
          messages: rows.map((row) => ({
            message: toMessage(row),
            seq: row.seq,
          })),
        });
      }
      return snapshots;
    },
    turnTimings: (limit) =>
      (
        selectTimings.all(limit) as { basis: string; created_at: number }[]
      ).flatMap((row) => {
        try {
          const basis = JSON.parse(row.basis) as DraftBasis;
          return [
            {
              at: row.created_at,
              model: basis.model,
              ms: basis.ms,
              ...(basis.firstMs !== undefined
                ? { firstMs: basis.firstMs }
                : {}),
            },
          ];
        } catch {
          return [];
        }
      }),
    restore: (snapshots) => {
      transaction(db, () => {
        for (const { conversation, messages } of snapshots) {
          deleteOne.run(conversation.id);
          repo.save(conversation);
          for (const { message, seq } of messages) writeMessage(message, seq);
        }
      });
    },
  };
  return repo;
}

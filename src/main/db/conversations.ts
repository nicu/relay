// Conversations with the Assistant and their messages (tables
// `conversations`, `conversation_messages`, 0022_conversations.sql; its
// `repo_question` column, 0025_repo_questions.sql; `tags`, `target` and
// `target_question`, 0034_chat_tags.sql). Local only: nothing here reaches
// Jira. JSON columns hold the shared shapes (shared/conversations.ts).

import type {
  Conversation,
  AgentHandoff,
  ConversationFilter,
  ConversationMessage,
} from '../../shared/conversations';
import type { DraftBasis, TurnTiming } from '../../shared/assistant';
import { rowsOf, transaction, type Database } from './database';

/** A conversation with every message row, to put back on undo. */
export interface ConversationSnapshot {
  conversation: Conversation;
  messages: { message: ConversationMessage; seq: number }[];
}

export interface ConversationsRepository {
  /** Every conversation, most recently updated first. */
  all(): Conversation[];
  /**
   * The conversations of a group, a rule, a project or tagging a key (the
   * filter's text aside), in `all` order.
   */
  filtered(
    filter: Pick<
      ConversationFilter,
      'kind' | 'ruleId' | 'projectKey' | 'mentions'
    >,
  ): Conversation[];
  get(id: string): Conversation | null;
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
  /**
   * The Assistant's answers with a draft for the issue (`draft.issueKey`),
   * in any chat, as `all` then `messages` order them (newest conversation
   * first, oldest answer first).
   */
  issueDrafts(issueKey: string): IssueDraft[];
  /** Each of these conversations' newest handoff to an outside app. */
  lastHandoffs(
    ids: string[],
  ): Map<string, { handoff: AgentHandoff; at: number }>;
  /** Each of these conversations' newest user or assistant message. */
  lastMessages(
    ids: string[],
  ): Map<string, { role: 'user' | 'assistant'; text: string; at: number }>;
  /** Those of these conversations with an answer whose draft still waits. */
  withWaitingDrafts(ids: string[]): Set<string>;
  /**
   * Those of these conversations with a user or assistant message
   * containing `text`.
   */
  matchingMessages(text: string, ids: string[]): Set<string>;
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

/** An answer's draft on an issue, with what `issueDrafts` reads of it. */
export type IssueDraft = Pick<
  ConversationMessage,
  'id' | 'conversationId' | 'basis' | 'createdAt'
> &
  Required<Pick<ConversationMessage, 'draft'>>;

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
  scope: string | null;
  tags: string;
  target: string | null;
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
  skill_id: string | null;
  draft: string | null;
  basis: string | null;
  steps: string | null;
  tool: string | null;
  error: string | null;
  reason: string | null;
  repo_question: string | null;
  target_question: string | null;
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
/** A handoff; one saved while skills were recipes names `recipeId`. */
function handoffOf(text: string | null): AgentHandoff | undefined {
  const handoff = optional<AgentHandoff & { params: { recipeId?: string } }>(
    text,
  );
  if (!handoff?.params?.recipeId) return handoff;
  const { recipeId, ...params } = handoff.params;
  return { ...handoff, params: { skillId: recipeId, ...params } };
}
const stringify = (value: unknown) =>
  value === undefined ? null : JSON.stringify(value);

function toConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    ...(row.scope ? { scope: optional(row.scope) } : {}),
    tags: json<string[]>(row.tags, []),
    ...(row.target ? { target: row.target } : {}),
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
  if (row.skill_id) message.skillId = row.skill_id;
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
  const target = optional<ConversationMessage['targetQuestion']>(
    row.target_question,
  );
  if (target) message.targetQuestion = target;
  const rule = optional<ConversationMessage['rule']>(row.rule);
  if (rule) message.rule = rule;
  const handoff = handoffOf(row.handoff);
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
  const upsert = db.prepare(
    `INSERT INTO conversations
       (id, scope, tags, target, title, repos, context, origin, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       scope = excluded.scope, tags = excluded.tags, target = excluded.target,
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
       (id, conversation_id, seq, role, text, skill_id, draft, basis, steps,
        tool, error, reason, repo_question, target_question, rule, handoff,
        created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const updateMessage = db.prepare(
    `UPDATE conversation_messages SET
       role = ?, text = ?, skill_id = ?, draft = ?, basis = ?, steps = ?,
       tool = ?, error = ?, reason = ?, repo_question = ?,
       target_question = ?, rule = ?, handoff = ?
     WHERE id = ?`,
  );
  const selectIssueDrafts = db.prepare(
    `SELECT m.id, m.conversation_id, m.draft, m.basis, m.created_at
       FROM conversation_messages m
       JOIN conversations c ON c.id = m.conversation_id
      WHERE m.role = 'assistant' AND m.draft IS NOT NULL
        AND json_valid(m.draft) AND json_extract(m.draft, '$.issueKey') = ?
      ORDER BY c.updated_at DESC, c.created_at DESC, m.seq`,
  );
  // The aggregates read only the conversations asked for (a JSON array).
  const IN_IDS = 'conversation_id IN (SELECT value FROM json_each(?))';
  const selectHandoffs = db.prepare(
    `SELECT m.conversation_id, m.handoff, m.created_at
       FROM conversation_messages m
       JOIN (SELECT conversation_id, MAX(seq) AS seq
               FROM conversation_messages
              WHERE handoff IS NOT NULL AND ${IN_IDS}
              GROUP BY conversation_id) last
         ON last.conversation_id = m.conversation_id AND last.seq = m.seq`,
  );
  const selectLast = db.prepare(
    `SELECT m.conversation_id, m.role, m.text, m.created_at
       FROM conversation_messages m
       JOIN (SELECT conversation_id, MAX(seq) AS seq
               FROM conversation_messages
              WHERE role IN ('user', 'assistant') AND ${IN_IDS}
              GROUP BY conversation_id) last
         ON last.conversation_id = m.conversation_id AND last.seq = m.seq`,
  );
  const selectDrafts = db.prepare(
    `SELECT DISTINCT conversation_id FROM conversation_messages
      WHERE draft IS NOT NULL AND json_extract(draft, '$.state') = 'draft'
        AND ${IN_IDS}`,
  );
  const selectTimings = db.prepare(
    `SELECT basis, created_at FROM conversation_messages
      WHERE role = 'assistant' AND basis IS NOT NULL
        AND json_extract(basis, '$.modelCalls') IS NOT NULL
      ORDER BY created_at DESC LIMIT ?`,
  );
  const selectMatching = db.prepare(
    `SELECT DISTINCT conversation_id FROM conversation_messages
      WHERE role IN ('user', 'assistant') AND text LIKE ? ESCAPE '\\'
        AND ${IN_IDS}`,
  );
  const selectSummaries = db.prepare(
    `SELECT key, summary, issue_type AS type FROM issues
      WHERE key IN (SELECT value FROM json_each(?))`,
  );
  // One statement per shape of filter, by its SQL.
  const filters = new Map<string, ReturnType<Database['prepare']>>();
  const filterStatement = (where: string[]) => {
    const sql = `SELECT * FROM conversations
      ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY updated_at DESC, created_at DESC`;
    let prepared = filters.get(sql);
    if (!prepared) {
      prepared = db.prepare(sql);
      filters.set(sql, prepared);
    }
    return prepared;
  };
  // As `toConversation` reads a row: an unreadable origin is the app's.
  const SCHEDULED =
    "json_valid(origin) AND json_extract(origin, '$.kind') IS NOT 'app'";
  const KIND_WHERE = {
    chats: `NOT (${SCHEDULED})`,
    scheduled: SCHEDULED,
  };

  const writeMessage = (message: ConversationMessage, seq: number) =>
    insertMessage.run(
      message.id,
      message.conversationId,
      seq,
      message.role,
      message.text,
      message.skillId ?? null,
      stringify(message.draft),
      stringify(message.basis),
      stringify(message.steps),
      stringify(message.tool),
      message.error ?? null,
      message.reason ?? null,
      stringify(message.repoQuestion),
      stringify(message.targetQuestion),
      stringify(message.rule),
      stringify(message.handoff),
      message.createdAt,
    );

  const repo: ConversationsRepository = {
    all: () => rowsOf<ConversationRow>(selectAll.all()).map(toConversation),
    get: (id) => {
      const row = selectOne.get(id) as ConversationRow | undefined;
      return row ? toConversation(row) : null;
    },
    filtered: (filter) => {
      const where: string[] = [];
      const params: string[] = [];
      if (filter.kind) where.push(KIND_WHERE[filter.kind]);
      if (filter.mentions) {
        where.push(
          `json_valid(tags) AND EXISTS
             (SELECT 1 FROM json_each(tags) WHERE value = ?)`,
        );
        params.push(filter.mentions);
      }
      if (filter.ruleId) {
        where.push(
          `json_valid(scope) AND json_extract(scope, '$.kind') = 'rule'
             AND json_extract(scope, '$.id') = ?`,
        );
        params.push(filter.ruleId);
      }
      if (filter.projectKey) {
        where.push(
          `json_valid(scope) AND json_extract(scope, '$.kind') = 'project'
             AND json_extract(scope, '$.key') = ?`,
        );
        params.push(filter.projectKey);
      }
      return rowsOf<ConversationRow>(filterStatement(where).all(...params)).map(
        toConversation,
      );
    },
    save: (c) => {
      upsert.run(
        c.id,
        stringify(c.scope),
        JSON.stringify(c.tags),
        c.target ?? null,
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
      rowsOf<MessageRow>(selectMessages.all(conversationId)).map(toMessage),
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
        m.skillId ?? null,
        stringify(m.draft),
        stringify(m.basis),
        stringify(m.steps),
        stringify(m.tool),
        m.error ?? null,
        m.reason ?? null,
        stringify(m.repoQuestion),
        stringify(m.targetQuestion),
        stringify(m.rule),
        stringify(m.handoff),
        m.id,
      );
    },
    removeMessage: (id) => {
      deleteMessage.run(id);
    },
    issueDrafts: (issueKey) =>
      rowsOf<
        Pick<
          MessageRow,
          'id' | 'conversation_id' | 'draft' | 'basis' | 'created_at'
        >
      >(selectIssueDrafts.all(issueKey)).flatMap((row) => {
        const draft = optional<ConversationMessage['draft']>(row.draft);
        if (!draft) return [];
        const basis = optional<ConversationMessage['basis']>(row.basis);
        return [
          {
            id: row.id,
            conversationId: row.conversation_id,
            draft,
            ...(basis ? { basis } : {}),
            createdAt: row.created_at,
          },
        ];
      }),
    lastHandoffs: (ids) => {
      const rows = rowsOf<{
        conversation_id: string;
        handoff: string;
        created_at: number;
      }>(selectHandoffs.all(JSON.stringify(ids)));
      return new Map(
        rows.flatMap((row) => {
          const handoff = handoffOf(row.handoff);
          return handoff
            ? [[row.conversation_id, { handoff, at: row.created_at }] as const]
            : [];
        }),
      );
    },
    lastMessages: (ids) => {
      const rows = rowsOf<{
        conversation_id: string;
        role: 'user' | 'assistant';
        text: string;
        created_at: number;
      }>(selectLast.all(JSON.stringify(ids)));
      return new Map(
        rows.map((row) => [
          row.conversation_id,
          { role: row.role, text: row.text, at: row.created_at },
        ]),
      );
    },
    withWaitingDrafts: (ids) =>
      new Set(
        rowsOf<{ conversation_id: string }>(
          selectDrafts.all(JSON.stringify(ids)),
        ).map((row) => row.conversation_id),
      ),
    matchingMessages: (text, ids) =>
      new Set(
        rowsOf<{ conversation_id: string }>(
          selectMatching.all(likePattern(text), JSON.stringify(ids)),
        ).map((row) => row.conversation_id),
      ),
    issueSummaries: (keys) =>
      new Map(
        rowsOf<{ key: string; summary: string; type: string }>(
          selectSummaries.all(JSON.stringify([...new Set(keys)])),
        ).map((row) => [row.key, { summary: row.summary, type: row.type }]),
      ),
    snapshot: (ids) => {
      const snapshots: ConversationSnapshot[] = [];
      for (const id of ids) {
        const conversation = repo.get(id);
        if (!conversation) continue;
        const rows = rowsOf<MessageRow>(selectMessages.all(id));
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

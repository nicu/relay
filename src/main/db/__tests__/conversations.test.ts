// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type {
  Conversation,
  ConversationMessage,
  MessageDraft,
} from '../../../shared/conversations';
import { testDatabase } from '../../../test/db';
import { createConversationsRepository } from '../conversations';

const conversation = (
  id: string,
  issueKey: string | undefined,
  updatedAt: number,
): Conversation => ({
  id,
  ...(issueKey ? { issueKey } : {}),
  title: id,
  repos: 'auto',
  context: [],
  origin: { kind: 'app' },
  createdAt: 1,
  updatedAt,
});

const draft: MessageDraft = {
  target: { kind: 'description' },
  text: 'New text',
  state: 'draft',
} as MessageDraft;

const message = (
  id: string,
  conversationId: string,
  fields: Partial<ConversationMessage> = {},
): ConversationMessage => ({
  id,
  conversationId,
  role: 'assistant',
  text: id,
  createdAt: 10,
  ...fields,
});

describe('conversations on a real schema', () => {
  it("reads the answers with a draft in the issue's conversations", () => {
    const repo = createConversationsRepository(testDatabase());
    repo.save(conversation('older', 'NW-1', 1));
    repo.save(conversation('newer', 'NW-1', 5));
    repo.save(conversation('elsewhere', 'NW-2', 9));
    repo.save(conversation('general', undefined, 9));
    repo.addMessage(message('o1', 'older', { draft }));
    repo.addMessage(message('n0', 'newer', { role: 'user', draft }));
    repo.addMessage(message('n1', 'newer'));
    repo.addMessage(message('n2', 'newer', { draft, createdAt: 20 }));
    repo.addMessage(message('n3', 'newer', { draft }));
    repo.addMessage(message('e1', 'elsewhere', { draft }));
    repo.addMessage(message('g1', 'general', { draft }));

    expect(repo.issueDrafts('NW-1')).toEqual([
      { id: 'n2', conversationId: 'newer', draft, createdAt: 20 },
      { id: 'n3', conversationId: 'newer', draft, createdAt: 10 },
      { id: 'o1', conversationId: 'older', draft, createdAt: 10 },
    ]);
  });
});

describe('the conversation list', () => {
  const seeded = () => {
    const db = testDatabase();
    const repo = createConversationsRepository(db);
    repo.save(conversation('issue', 'NW-1', 5));
    repo.save(conversation('other-issue', 'NW-2', 4));
    repo.save({
      ...conversation('rule', undefined, 3),
      scope: { kind: 'rule', id: 'r1' },
    } as Conversation);
    repo.save({
      ...conversation('scheduled', undefined, 2),
      origin: { kind: 'rule', ruleId: 'r2' },
    } as Conversation);
    repo.save(conversation('general', undefined, 1));
    return { db, repo };
  };
  const ids = (list: Conversation[]) => list.map((c) => c.id);

  it('filters by kind, issue and rule, newest first', () => {
    const { repo } = seeded();
    expect(ids(repo.filtered({}))).toEqual(ids(repo.all()));
    expect(ids(repo.filtered({ kind: 'issue' }))).toEqual([
      'issue',
      'other-issue',
    ]);
    expect(ids(repo.filtered({ kind: 'general' }))).toEqual([
      'rule',
      'scheduled',
      'general',
    ]);
    expect(ids(repo.filtered({ kind: 'scheduled' }))).toEqual(['scheduled']);
    expect(ids(repo.filtered({ issueKey: 'NW-2' }))).toEqual(['other-issue']);
    expect(ids(repo.filtered({ ruleId: 'r1' }))).toEqual(['rule']);
    expect(ids(repo.filtered({ kind: 'issue', ruleId: 'r1' }))).toEqual([]);
  });

  it('reads the newest message, handoff and waiting drafts of the ones asked', () => {
    const { repo } = seeded();
    for (const id of ['issue', 'other-issue']) {
      repo.addMessage(message(`${id}-1`, id, { role: 'user', text: 'Hello' }));
      repo.addMessage(
        message(`${id}-2`, id, {
          draft,
          handoff: { target: 'claude-code' } as never,
          createdAt: 20,
        }),
      );
    }
    expect([...repo.lastMessages(['issue']).entries()]).toEqual([
      ['issue', { role: 'assistant', text: 'issue-2', at: 20 }],
    ]);
    expect([...repo.lastHandoffs(['issue']).keys()]).toEqual(['issue']);
    expect(repo.withWaitingDrafts(['issue', 'general'])).toEqual(
      new Set(['issue']),
    );
    expect(repo.matchingMessages('hello', ['other-issue', 'rule'])).toEqual(
      new Set(['other-issue']),
    );
  });

  it("reads the stored issues' summaries in one go", () => {
    const { db, repo } = seeded();
    db.prepare(
      `INSERT INTO issues (key, id, project_key, summary, status_id, status_name,
         status_category, issue_type, created_at, updated_at, raw)
       VALUES ('NW-1', '1', 'NW', 'Fix it', '1', 'To Do', 'new', 'Bug', 1, 1, '{}')`,
    ).run();
    expect(repo.issueSummaries(['NW-1', 'NW-1', 'NW-9'])).toEqual(
      new Map([['NW-1', { summary: 'Fix it', type: 'Bug' }]]),
    );
  });
});

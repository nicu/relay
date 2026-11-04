// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Action } from '../../../shared/rules/model';
import { testDatabase } from '../../../test/db';
import { createConversationsRepository } from '../conversations';
import { createInboxRepository } from '../inbox';
import { createRulesRepository, type AskReview, type RuleAsk } from '../rules';

const action = { do: 'assign' } as unknown as Action;

const ask = (
  id: string,
  fields: Partial<RuleAsk> = {},
  review?: AskReview,
): RuleAsk => ({
  id,
  ruleId: 'r1',
  issueKey: 'NW-1',
  action,
  createdAt: 1,
  resolvedAt: null,
  ...(review ? { review } : {}),
  ...fields,
});

describe('rules on a real schema', () => {
  it('reads the events no level was decided for', () => {
    const db = testDatabase();
    const inbox = createInboxRepository(db);
    const rules = createRulesRepository(db);
    inbox.upsertEvents(
      ['a', 'b', 'c'].map((id) => ({
        id,
        issueKey: 'NW-1',
        type: 'comment' as const,
        at: 1,
      })),
    );
    rules.setLevels([{ eventId: 'b', level: 'hidden', ruleIds: [] }], 1);
    expect(rules.undecided()).toEqual(new Set(['a', 'c']));
  });

  it('reads the matches holding now', () => {
    const rules = createRulesRepository(testDatabase());
    rules.syncMatches('r1', ['NW-1', 'NW-2'], 1);
    rules.syncMatches('r1', ['NW-2'], 2);
    rules.syncMatches('r2', ['NW-3'], 3);
    expect(rules.activeMatches()).toEqual([
      { ruleId: 'r1', subject: 'NW-2', since: 1, active: true },
      { ruleId: 'r2', subject: 'NW-3', since: 3, active: true },
    ]);
  });

  it('reads the open asks, and one ask by id', () => {
    const rules = createRulesRepository(testDatabase());
    rules.addAsk(ask('late', { createdAt: 5 }));
    rules.addAsk(ask('done', { createdAt: 2, resolvedAt: 3 }));
    rules.addAsk(
      ask('early', { createdAt: 1 }, { conversationId: 'c1', note: true }),
    );
    expect(rules.openAsks().map((one) => one.id)).toEqual(['early', 'late']);
    expect(rules.openAsks()[0].review).toEqual({
      conversationId: 'c1',
      note: true,
    });
    expect(rules.ask('done')).toEqual(
      ask('done', { createdAt: 2, resolvedAt: 3 }),
    );
    expect(rules.ask('missing')).toBeNull();
  });

  it('reads the review asks whose draft was dealt with', () => {
    const db = testDatabase();
    const rules = createRulesRepository(db);
    const conversations = createConversationsRepository(db);
    conversations.save({
      id: 'c1',
      tags: [],
      title: 'c1',
      repos: 'auto',
      context: [],
      origin: { kind: 'app' },
      createdAt: 1,
      updatedAt: 1,
    });
    const answer = (id: string, state?: string) =>
      conversations.addMessage({
        id,
        conversationId: 'c1',
        role: 'assistant',
        text: id,
        createdAt: 1,
        ...(state
          ? {
              draft: {
                target: { kind: 'comment' },
                text: 'x',
                state,
              } as never,
            }
          : {}),
      });
    answer('posted', 'posted');
    answer('waiting', 'draft');
    answer('plain');
    const review = (messageId: string, more: Partial<AskReview> = {}) => ({
      conversationId: 'c1',
      messageId,
      ...more,
    });
    rules.addAsk(ask('gone', { createdAt: 1 }, { conversationId: 'c-gone' }));
    rules.addAsk(ask('settled', { createdAt: 2 }, review('posted')));
    rules.addAsk(ask('waiting', {}, review('waiting')));
    rules.addAsk(ask('no-draft', {}, review('plain')));
    rules.addAsk(ask('unwritten', {}, review('later')));
    rules.addAsk(ask('failed', {}, review('posted', { error: 'Broke' })));
    rules.addAsk(ask('note', {}, review('posted', { note: true })));
    rules.addAsk(ask('no-message', {}, { conversationId: 'c1' }));
    rules.addAsk(ask('resolved', { resolvedAt: 5 }, review('posted')));
    rules.addAsk(ask('not-a-review'));
    rules.addAsk(
      ask('empty-error', { createdAt: 3 }, review('posted', { error: '' })),
    );

    expect(rules.settledReviews()).toEqual(['gone', 'settled', 'empty-error']);
  });
});

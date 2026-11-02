// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import {
  chatHarness,
  flush,
  MockRecipe,
  repository,
  RICH_FIELD,
} from './harness';

describe('asking the Assistant', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts a chat titled from the first words, and tells every window', () => {
    const h = chatHarness();
    const { conversationId, turnId } = h.asks.start({
      text: `  ${'word '.repeat(20)} `,
    });
    expect(turnId).toBeDefined();
    expect(h.repo.get(conversationId)?.title).toMatch(/^word word.*…$/);
    expect(h.changes.at(-1)).toEqual([topics.conversations()]);
  });

  it('starts an empty chat with no turn', () => {
    const h = chatHarness();
    const { conversationId, ...rest } = h.asks.start({
      scope: { kind: 'myWork' },
    });
    expect(rest).toEqual({});
    expect(h.repo.get(conversationId)?.title).toBe('My work');
    expect(h.changes).toHaveLength(1);
  });

  it('refuses words that are all blank, and a deleted chat', () => {
    const h = chatHarness();
    const { conversationId } = h.asks.start({});
    expect(() => h.asks.send({ conversationId, text: '  ' })).toThrow(
      'Ask something first.',
    );
    expect(() => h.asks.send({ conversationId: 'gone', text: 'Hi' })).toThrow(
      'That conversation was deleted.',
    );
  });

  describe('a recipe', () => {
    it('refuses one that no longer exists', () => {
      const h = chatHarness();
      expect(() => h.asks.runRecipe({ recipeId: 'gone' })).toThrow(
        'That recipe no longer exists.',
      );
    });

    it('runs in the issue’s latest chat, or a new one', () => {
      const h = chatHarness();
      h.recipes.push(MockRecipe());
      const first = h.asks.runRecipe({
        recipeId: 'recipe-1',
        issueKey: 'NW-1',
      });
      const issued = h.repo.get(first.conversationId)!;
      expect(issued.title).toBe('NW-1');
      expect(issued.context).toContain('issue');

      const other = MockRecipe({ id: 'recipe-2', name: 'Other' });
      h.recipes.push(other);
      const second = h.asks.runRecipe({
        recipeId: other.id,
        issueKey: 'NW-1',
      });
      expect(second.conversationId).toBe(first.conversationId);
    });

    it('reuses a turn of the same recipe for the same asker only', () => {
      const h = chatHarness();
      h.recipes.push(MockRecipe());
      const ask = (origin?: { kind: 'rule'; ruleId: string }) =>
        h.asks.runRecipe({
          recipeId: 'recipe-1',
          issueKey: 'NW-1',
          origin,
        }).turnId;
      const mine = ask();
      expect(ask()).toBe(mine);
      const rule = ask({ kind: 'rule', ruleId: 'r1' });
      expect(rule).not.toBe(mine);
      expect(ask({ kind: 'rule', ruleId: 'r1' })).toBe(rule);
      expect(ask({ kind: 'rule', ruleId: 'r2' })).not.toBe(rule);
    });

    it('gives a general chat Code only as Use code says, with a repository', () => {
      const recipe = MockRecipe({ reads: ['code'], scope: 'general' as never });
      const contextOf = (repositories: ReturnType<typeof repository>[]) => {
        const h = chatHarness({ repositories });
        h.recipes.push(recipe);
        const { conversationId } = h.asks.runRecipe({ recipeId: recipe.id });
        return h.repo.get(conversationId)?.context;
      };
      expect(contextOf([])).toEqual([]);
      expect(contextOf([repository('web')])).toEqual(['code']);
    });

    it('saves a new repository choice on the chat it runs in', () => {
      const h = chatHarness();
      h.recipes.push(MockRecipe());
      const { conversationId } = h.asks.start({ issueKey: 'NW-1' });
      h.asks.runRecipe({
        recipeId: 'recipe-1',
        conversationId,
        repos: 'all',
      });
      expect(h.repo.get(conversationId)?.repos).toBe('all');
    });

    it('makes the answer a draft on an issue, a note in a general chat', async () => {
      const h = chatHarness();
      h.issue('NW-1');
      h.recipes.push(MockRecipe());
      const onIssue = h.asks.runRecipe({
        recipeId: 'recipe-1',
        issueKey: 'NW-1',
      });
      const general = h.asks.runRecipe({
        recipeId: 'recipe-1',
        scope: { kind: 'myWork' },
      });
      expect(h.turn(onIssue.turnId).drafts).toBe(true);
      expect(h.turn(general.turnId).drafts).toBe(false);
      await flush();

      h.worker().answer('Steps');
      await flush();
      expect(h.repo.messages(onIssue.conversationId).at(-1)?.draft).toEqual({
        target: { kind: 'comment' },
        text: 'Steps',
        state: 'draft',
      });
      h.worker().answer('Steps');
      expect(
        h.repo.messages(general.conversationId).at(-1)?.draft,
      ).toBeUndefined();
    });
  });

  describe('regenerating', () => {
    it('answers the same request, with history stopping before it', async () => {
      const h = chatHarness();
      const { conversationId } = h.asks.start({ text: 'First' });
      await flush();
      h.worker().answer('One');
      h.asks.send({ conversationId, text: 'Second' });
      await flush();
      h.worker().answer('Two');
      await flush();
      const two = h.repo.messages(conversationId).at(-1)!;

      h.asks.regenerate({ messageId: two.id });
      await flush();

      expect(h.worker().turn.request).toBe('Second');
      expect(h.worker().turn.history).toEqual([
        { role: 'user', text: 'First' },
        { role: 'assistant', text: 'One' },
      ]);
    });

    it('refuses a message that isn’t an answer', async () => {
      const h = chatHarness();
      const { conversationId } = h.asks.start({ text: 'First' });
      const [asked] = h.repo.messages(conversationId);
      expect(() => h.asks.regenerate({ messageId: asked.id })).toThrow(
        'That answer was deleted.',
      );
    });

    it('drafts for the same field again', async () => {
      const h = chatHarness();
      h.issue('NW-1');
      const { conversationId } = h.generateField({
        issueKey: 'NW-1',
        field: 'description',
      });
      await flush();
      h.worker().answer('Text');
      await flush();
      const answer = h.repo.messages(conversationId).at(-1)!;
      expect(answer.draft?.target).toEqual({ kind: 'description' });

      h.asks.regenerate({ messageId: answer.id });
      await flush();
      expect(h.worker().turn.request).toContain(
        'Write the description of NW-1',
      );
    });
  });

  describe('✦ Generate', () => {
    it('refuses a field the issue doesn’t have', () => {
      const h = chatHarness();
      expect(() =>
        h.generateField({ issueKey: 'NW-1', field: 'customfield_9' }),
      ).toThrow('NW-1 has no such field.');
    });

    it('won’t run in another issue’s chat', () => {
      const h = chatHarness();
      const { conversationId } = h.asks.start({ issueKey: 'NW-2' });
      expect(() =>
        h.generateField({
          issueKey: 'NW-1',
          field: 'description',
          conversationId,
        }),
      ).toThrow("That conversation isn't about NW-1.");
    });

    it('uses the first recipe that writes the field', () => {
      const h = chatHarness();
      h.fields.push(RICH_FIELD);
      const writes = MockRecipe({
        target: {
          kind: 'field',
          fieldId: RICH_FIELD.id,
          fieldName: RICH_FIELD.name,
        },
      });
      h.recipes.push(MockRecipe({ id: 'comment' }), writes);
      const { turnId } = h.generateField({
        issueKey: 'NW-1',
        field: RICH_FIELD.id,
      });
      expect(h.turn(turnId).recipeId).toBe(writes.id);
    });

    it('passes over a recipe that needs code the chat won’t read', () => {
      const h = chatHarness();
      h.recipes.push(
        MockRecipe({ target: { kind: 'description' }, needsCode: true }),
      );
      const { conversationId, turnId } = h.generateField({
        issueKey: 'NW-1',
        field: 'description',
      });
      expect(h.turn(turnId).recipeId).toBeUndefined();
      expect(h.repo.messages(conversationId)[0].text).toBe(
        'Write the description',
      );
    });

    it('asked twice is one turn', () => {
      const h = chatHarness();
      const ask = () =>
        h.generateField({ issueKey: 'NW-1', field: 'description' });
      const first = ask();
      const second = ask();
      expect(second).toEqual(first);
      expect(h.repo.messages(first.conversationId)).toHaveLength(1);
    });
  });
});

describe('a handoff', () => {
  const handoff = (params = {}) =>
    ({
      target: 'claude-code',
      status: 'opened',
      ask: 'Fix it',
      prompt: 'Fix it',
      params,
    }) as never;

  it('is noted in the chat it left from, else the issue’s, else a new one', () => {
    const h = chatHarness();
    const made = h.chats.logHandoff({
      handoff: handoff({ issueKey: 'NW-1' }),
      title: 'Fix',
    });
    expect(h.repo.get(made)).toMatchObject({ issueKey: 'NW-1', title: 'Fix' });

    const again = h.chats.logHandoff({
      handoff: handoff({ issueKey: 'NW-1' }),
    });
    expect(again).toBe(made);
    expect(h.repo.messages(made).map((m) => [m.role, m.handoff?.ask])).toEqual([
      ['system', 'Fix it'],
      ['system', 'Fix it'],
    ]);
  });
});

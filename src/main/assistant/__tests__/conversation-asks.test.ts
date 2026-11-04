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

    it('runs on an issue in a new chat that tags it, or in the chat named', () => {
      const h = chatHarness();
      h.recipes.push(MockRecipe());
      const first = h.asks.runRecipe({
        recipeId: 'recipe-1',
        issueKey: 'NW-1',
      });
      const issued = h.repo.get(first.conversationId)!;
      expect(issued).toMatchObject({
        title: 'Testing instructions',
        tags: ['NW-1'],
        target: 'NW-1',
      });
      expect(issued.context).toContain('issue');
      expect(h.repo.messages(first.conversationId)[0].text).toBe(
        'Testing instructions for #NW-1',
      );
      expect(h.turn(first.turnId).issueKey).toBe('NW-1');

      const other = MockRecipe({ id: 'recipe-2', name: 'Other' });
      h.recipes.push(other);
      const second = h.asks.runRecipe({
        recipeId: other.id,
        issueKey: 'NW-2',
        conversationId: first.conversationId,
      });
      expect(second.conversationId).toBe(first.conversationId);
      expect(h.repo.get(first.conversationId)).toMatchObject({
        tags: ['NW-1', 'NW-2'],
        target: 'NW-2',
      });
    });

    it('makes a rule’s issues its tags, and keeps its other scope', () => {
      const h = chatHarness();
      h.recipes.push(MockRecipe({ scope: 'general' }));
      const tagged = h.asks.runRecipe({
        recipeId: 'recipe-1',
        scope: { kind: 'issues', keys: ['NW-1', 'NW-2'] },
      });
      expect(h.repo.get(tagged.conversationId)).toMatchObject({
        tags: ['NW-1', 'NW-2'],
      });
      expect(h.repo.get(tagged.conversationId)?.scope).toBeUndefined();
      const scoped = h.asks.runRecipe({
        recipeId: 'recipe-1',
        scope: { kind: 'project', key: 'NW' },
      });
      expect(h.repo.get(scoped.conversationId)).toMatchObject({
        scope: { kind: 'project', key: 'NW' },
        tags: [],
      });
    });

    it('reuses a turn of the same recipe for the same asker only', () => {
      const h = chatHarness();
      h.recipes.push(MockRecipe());
      const { conversationId } = h.asks.start({ tags: ['NW-1'] });
      const ask = (origin?: { kind: 'rule'; ruleId: string }) =>
        h.asks.runRecipe({
          recipeId: 'recipe-1',
          conversationId,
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

    it('gives a chat Code only as Use code says, with a repository', () => {
      const recipe = MockRecipe({ reads: ['code'], scope: 'general' });
      const contextOf = (repositories: ReturnType<typeof repository>[]) => {
        const h = chatHarness({ repositories });
        h.recipes.push(recipe);
        const { conversationId } = h.asks.runRecipe({ recipeId: recipe.id });
        return h.repo.get(conversationId)?.context;
      };
      expect(contextOf([])).not.toContain('code');
      expect(contextOf([repository('web')])).toContain('code');
    });

    it('saves a new repository choice on the chat it runs in', () => {
      const h = chatHarness();
      h.recipes.push(MockRecipe());
      const { conversationId } = h.asks.start({ tags: ['NW-1'] });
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
      h.recipes.push(MockRecipe({ id: 'general', scope: 'general' }));
      const general = h.asks.runRecipe({
        recipeId: 'general',
        scope: { kind: 'myWork' },
      });
      expect(h.turn(onIssue.turnId).drafts).toBe(true);
      expect(h.turn(general.turnId).drafts).toBe(false);
      await flush();

      h.worker().answer('Steps');
      await flush();
      expect(h.repo.messages(onIssue.conversationId).at(-1)?.draft).toEqual({
        issueKey: 'NW-1',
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
      expect(h.worker().turn.issueKey).toBe('NW-1');
    });
  });

  describe('✦ Generate', () => {
    it('refuses a field the issue doesn’t have', () => {
      const h = chatHarness();
      expect(() =>
        h.generateField({ issueKey: 'NW-1', field: 'customfield_9' }),
      ).toThrow('NW-1 has no such field.');
    });

    it('tags the issue in the chat it’s asked in, as its target', () => {
      const h = chatHarness();
      const { conversationId } = h.asks.start({ tags: ['NW-2'] });
      const { turnId } = h.generateField({
        issueKey: 'NW-1',
        field: 'description',
        conversationId,
      });
      expect(h.repo.get(conversationId)).toMatchObject({
        tags: ['NW-2', 'NW-1'],
        target: 'NW-1',
      });
      expect(h.turn(turnId).issueKey).toBe('NW-1');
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
        'Write the description for #NW-1',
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

  it('is noted in the chat it left from, else a new one with its tags', () => {
    const h = chatHarness();
    const made = h.chats.logHandoff({
      handoff: handoff({ tags: ['NW-1'] }),
      title: 'Fix',
    });
    expect(h.repo.get(made)).toMatchObject({ tags: ['NW-1'], title: 'Fix' });

    const again = h.chats.logHandoff({
      conversationId: made,
      handoff: handoff({ tags: ['NW-1'] }),
    });
    expect(again).toBe(made);
    expect(h.repo.messages(made).map((m) => [m.role, m.handoff?.ask])).toEqual([
      ['system', 'Fix it'],
      ['system', 'Fix it'],
    ]);
  });
});

describe('a chat’s tags', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('adds what each question tags, first named first', () => {
    const h = chatHarness();
    const { conversationId } = h.asks.start({ text: 'Compare #NW-1 and NW-2' });
    h.asks.send({ conversationId, text: 'and #OPS-3, #NW-1 again' });
    expect(h.repo.get(conversationId)?.tags).toEqual(['NW-1', 'NW-2', 'OPS-3']);
    expect(h.repo.filtered({ mentions: 'OPS-3' }).map((c) => c.id)).toEqual([
      conversationId,
    ]);
  });

  it('reads each tag Relay holds into the prompt, and names the rest', async () => {
    const h = chatHarness();
    h.issue('NW-1');
    const { conversationId } = h.asks.start({
      text: 'How do #NW-1 and #NW-9 relate?',
    });
    await flush();
    const { instructions, issueKey } = h.worker().turn;
    expect(instructions).toContain('# Issue NW-1:');
    expect(instructions).toMatch(/# Tagged, not in Relay\nNW-9/);
    // A plain question about two tags is for neither: no code diff by key.
    expect(issueKey).toBeNull();
    expect(h.repo.get(conversationId)?.target).toBeUndefined();
  });

  it('keeps the newest 8 in full, and says which it left out', async () => {
    const h = chatHarness();
    const keys = Array.from({ length: 10 }, (_, n) => `NW-${n + 1}`);
    for (const key of keys) h.issue(key);
    h.asks.start({ text: keys.map((key) => `#${key}`).join(' ') });
    await flush();
    const { instructions } = h.worker().turn;
    expect(instructions).not.toContain('# Issue NW-1:');
    expect(instructions).toContain('# Issue NW-3:');
    expect(instructions).toContain('# Issue NW-10:');
    expect(instructions).toMatch(/# Tagged earlier\nNW-1, NW-2: left out/);
  });

  it('runs a recipe on the only tag', async () => {
    const h = chatHarness();
    h.issue('NW-1');
    h.recipes.push(MockRecipe());
    const { conversationId } = h.asks.start({ text: 'About #NW-1' });
    await flush();
    h.worker().answer('Sure');
    await flush();
    const { turnId } = h.asks.runRecipe({
      recipeId: 'recipe-1',
      conversationId,
    });
    expect(h.turn(turnId).issueKey).toBe('NW-1');
  });
});

describe('Which issue is this for?', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A chat tagging NW-1 and NW-2, answered once, with a recipe asked. */
  const asked = async () => {
    const h = chatHarness();
    h.issue('NW-1');
    h.issue('NW-2');
    h.recipes.push(MockRecipe());
    const { conversationId } = h.asks.start({ text: 'Compare #NW-1, #NW-2' });
    await flush();
    h.worker().answer('They differ');
    await flush();
    const { turnId } = h.asks.runRecipe({
      recipeId: 'recipe-1',
      conversationId,
    });
    await flush();
    const question = h.repo
      .messages(conversationId)
      .find((m) => m.targetQuestion)!;
    return { h, conversationId, turnId, question };
  };

  it('asks with a button per tag, holding the recipe’s turn', async () => {
    const { h, turnId, question } = await asked();
    expect(h.workers).toHaveLength(1);
    expect(question).toMatchObject({
      role: 'system',
      text: 'Which issue is this for?',
      targetQuestion: {
        candidates: ['NW-1', 'NW-2'],
        paused: { turnId },
      },
    });
    expect(h.turn(turnId).state).toBe('waiting');
  });

  it('runs the turn for the pick, and keeps it for the next', async () => {
    const { h, conversationId, turnId, question } = await asked();
    h.targets.answer(question.id, 'NW-2');
    await flush();
    expect(h.worker().turn.issueKey).toBe('NW-2');
    expect(h.turn(turnId).issueKey).toBe('NW-2');
    expect(h.repo.message(question.id)?.targetQuestion).toMatchObject({
      answer: 'NW-2',
    });
    expect(h.repo.message(question.id)?.text).toBe('For NW-2');
    expect(h.repo.get(conversationId)?.target).toBe('NW-2');
    h.worker().answer('Steps');
    await flush();
    expect(h.repo.messages(conversationId).at(-1)?.draft?.issueKey).toBe(
      'NW-2',
    );
    // The next recipe goes to the pick without asking.
    const next = h.asks.runRecipe({ recipeId: 'recipe-1', conversationId });
    expect(h.turn(next.turnId).issueKey).toBe('NW-2');
  });

  it('takes a message that is one tag alone as the answer', async () => {
    const { h, conversationId, turnId, question } = await asked();
    const sent = h.asks.send({ conversationId, text: '#NW-1' });
    expect(sent.turnId).toBe(turnId);
    await flush();
    expect(h.worker().turn.issueKey).toBe('NW-1');
    expect(h.repo.message(question.id)?.targetQuestion?.answer).toBe('NW-1');
  });

  it('drops the question for anything else asked, and asks on the next recipe', async () => {
    const { h, conversationId, turnId, question } = await asked();
    h.asks.send({ conversationId, text: 'Never mind, what is NW-1?' });
    expect(h.turn(turnId).state).toBe('cancelled');
    expect(h.repo.message(question.id)?.targetQuestion).toMatchObject({
      dropped: true,
    });
    await flush();
    h.worker().answer('A bug');
    await flush();
    h.asks.runRecipe({ recipeId: 'recipe-1', conversationId });
    await flush();
    const open = h.repo
      .messages(conversationId)
      .filter((m) => m.targetQuestion && !m.targetQuestion.dropped);
    expect(open).toHaveLength(1);
  });

  it('asks for a #tag when the chat has none', async () => {
    const h = chatHarness();
    h.recipes.push(MockRecipe());
    const { conversationId } = h.asks.start({ recipeId: 'recipe-1' });
    await flush();
    const question = h.repo
      .messages(conversationId)
      .find((m) => m.targetQuestion)!;
    expect(question.targetQuestion?.candidates).toEqual([]);
    expect(question.text).toContain('#');
    h.targets.answer(question.id, '#nw-5');
    expect(h.repo.get(conversationId)).toMatchObject({
      tags: ['NW-5'],
      target: 'NW-5',
    });
  });

  it('asks again on Change; the pick applies from the next turn', async () => {
    const { h, conversationId, question } = await asked();
    h.targets.answer(question.id, 'NW-2');
    h.targets.reopen(question.id);
    expect(h.repo.message(question.id)?.targetQuestion).toEqual({
      candidates: ['NW-1', 'NW-2'],
    });
    h.targets.answer(question.id, 'NW-1');
    expect(h.repo.get(conversationId)?.target).toBe('NW-1');
  });

  it('fails a rule’s turn that needs one issue instead of asking', async () => {
    const h = chatHarness();
    h.recipes.push(MockRecipe());
    const { turnId } = h.asks.runRecipe({
      recipeId: 'recipe-1',
      scope: { kind: 'issues', keys: ['NW-1', 'NW-2'] },
      origin: { kind: 'rule', ruleId: 'r1' },
    });
    await flush();
    expect(h.turn(turnId)).toMatchObject({ state: 'failed' });
    expect(h.turn(turnId).error).toContain('Which issue');
  });
});

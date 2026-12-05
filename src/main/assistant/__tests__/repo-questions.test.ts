// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chatHarness,
  flush,
  MockSkill,
  repository,
  type ChatHarness,
} from './harness';

const CODE_SKILL = MockSkill({ reads: ['issue', 'code'], needsCode: true });
/** Reads code when there is some (a skill of the user's), not about it. */
const READS_CODE = MockSkill({ reads: ['issue', 'comments', 'code'] });

/** An issue's skill that reads code, with `repositories` linked and started. */
async function askSkill(h: ChatHarness, key = 'NW-1') {
  h.issue(key);
  h.skills.push(CODE_SKILL);
  const ran = h.asks.runSkill({ skillId: CODE_SKILL.id, issueKey: key });
  await flush();
  return ran;
}

const questionOf = (h: ChatHarness, conversationId: string) =>
  h.repo.messages(conversationId).find((m) => m.repoQuestion)!;

describe('repository questions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('which repository', () => {
    const paused = async () => {
      const h = chatHarness({
        repositories: [repository('web'), repository('api')],
        projectRepos: { NW: ['api'] },
      });
      const ran = await askSkill(h);
      expect(h.worker().turn.askWhenUnsure).toBe(true);
      h.worker().say({ type: 'unsure' });
      await flush();
      return { h, ...ran, question: questionOf(h, ran.conversationId) };
    };

    it('holds the turn and ticks the project’s last pick', async () => {
      const { h, turnId, question } = await paused();
      expect(h.turn(turnId).state).toBe('waiting');
      expect(h.turn(turnId).messageId).toBe(question.id);
      expect(question.text).toBe('Which repository?');
      expect(question.repoQuestion).toMatchObject({
        kind: 'ambiguous',
        projectKey: 'NW',
      });
      expect(
        question.repoQuestion!.candidates.filter((c) => c.suggested),
      ).toEqual([expect.objectContaining({ id: 'api' })]);
      expect(h.worker().stopped).toBe(true);
    });

    it('runs the held turn again under its id, reading the pick', async () => {
      const { h, conversationId, turnId, question } = await paused();
      await h.questions.answerRepos(question.id, ['web']);
      await flush();

      expect(h.workers).toHaveLength(2);
      expect(h.turn(turnId).state).toBe('running');
      expect(h.worker().turn.code).toMatchObject({ choice: ['web'] });
      expect(h.repo.get(conversationId)?.repos).toEqual(['web']);
      expect(h.prefs().projectRepos.NW).toEqual(['web']);
      const answered = h.repo.message(question.id)!.repoQuestion!;
      expect(answered.paused).toBeUndefined();
      expect(answered.answer).toEqual({ kind: 'repos', repoIds: ['web'] });
    });

    it('isn’t failed by the paused worker exiting late', async () => {
      const { h, turnId, question } = await paused();
      const old = h.worker();
      await h.questions.answerRepos(question.id, ['web']);
      await flush();
      expect(h.turn(turnId).state).toBe('running');

      // The old worker outlives its grace, or answers late.
      old.say({ type: 'delta', text: 'from before' } as never);
      old.exit();
      await flush();
      expect(h.turn(turnId).state).toBe('running');
      expect(h.turn(turnId).error).toBeUndefined();

      h.worker().exit();
      expect(h.turn(turnId).error).toBe('The Assistant stopped unexpectedly.');
    });

    it('refuses a pick of nothing it knows', async () => {
      const { h, question } = await paused();
      await expect(
        h.questions.answerRepos(question.id, ['gone']),
      ).rejects.toThrow('Pick a repository first.');
    });

    it('only saves the choice once the chat was stopped', async () => {
      const { h, conversationId, turnId, question } = await paused();
      h.runner.stopConversation(conversationId);
      expect(h.turn(turnId).state).toBe('cancelled');

      await h.questions.answerRepos(question.id, 'all');
      await flush();
      expect(h.workers).toHaveLength(1);
      expect(h.repo.get(conversationId)?.repos).toBe('all');
    });

    it('answers without code: the turn runs with none, and so do later ones', async () => {
      const { h, conversationId, question } = await paused();
      h.questions.answerWithoutCode(question.id);
      await flush();
      expect(h.worker().turn.code).toBeNull();
      h.worker().answer('From Jira');
      await flush();
      h.asks.send({ conversationId, text: 'And now?' });
      await flush();
      expect(h.worker().turn.code).toBeNull();
    });

    it('opens the question again with the repositories linked now', async () => {
      const { h, conversationId, question } = await paused();
      h.questions.answerWithoutCode(question.id);
      await flush();
      h.setPrefs({
        repositories: [repository('web'), repository('new')],
      });

      h.questions.reopen(question.id);

      const open = h.repo.message(question.id)!.repoQuestion!;
      expect(open.answer).toBeUndefined();
      expect(open.candidates.map((c) => c.id)).toEqual(['web', 'new']);
      expect(h.repo.get(conversationId)?.repos).toEqual([]);
    });
  });

  it('asks for a repository when a skill needs code and none is linked', async () => {
    const h = chatHarness();
    const { conversationId, turnId } = await askSkill(h);
    expect(h.workers).toHaveLength(0);
    expect(h.turn(turnId).state).toBe('waiting');
    const question = questionOf(h, conversationId);
    expect(question.text).toBe('No repository linked');
    expect(question.repoQuestion?.kind).toBe('missing');

    h.setPrefs({ repositories: [repository('web')] });
    h.box.linked = { id: 'web' };
    await h.questions.linkAndRead(question.id);
    await flush();
    expect(h.worker().turn.code).toMatchObject({ choice: ['web'] });
  });

  it('runs a skill that only reads code without it when none is linked', async () => {
    const h = chatHarness();
    h.issue('NW-1');
    h.skills.push(READS_CODE);
    const { conversationId, turnId } = h.asks.runSkill({
      skillId: READS_CODE.id,
      issueKey: 'NW-1',
    });
    await flush();
    expect(h.turn(turnId).state).not.toBe('waiting');
    expect(h.worker().turn.code).toBeNull();
    expect(h.repo.messages(conversationId).some((m) => m.repoQuestion)).toBe(
      false,
    );
  });

  it('runs nothing when linking a folder is cancelled', async () => {
    const h = chatHarness();
    const { conversationId, turnId } = await askSkill(h);
    await h.questions.linkAndRead(questionOf(h, conversationId).id);
    await flush();
    expect(h.turn(turnId).state).toBe('waiting');
    expect(h.workers).toHaveLength(0);
  });

  it('fails a rule’s skill when none is linked: a rule can’t be asked', async () => {
    const h = chatHarness();
    h.issue('NW-1');
    h.skills.push(CODE_SKILL);
    const { conversationId, turnId } = h.asks.runSkill({
      skillId: CODE_SKILL.id,
      issueKey: 'NW-1',
      origin: { kind: 'rule', ruleId: 'r1' },
    });
    await flush();
    expect(h.turn(turnId)).toMatchObject({
      state: 'failed',
      reason: 'no-repo',
    });
    expect(h.repo.messages(conversationId).at(-1)?.reason).toBe('no-repo');
  });

  it('skipping saves no code and runs the held turn', async () => {
    const h = chatHarness();
    const { conversationId } = await askSkill(h);
    h.questions.skip(questionOf(h, conversationId).id);
    await flush();
    expect(h.repo.get(conversationId)?.repos).toEqual([]);
    expect(h.worker().turn.code).toBeNull();
  });

  describe('no change found', () => {
    const notFound = async () => {
      const h = chatHarness({ repositories: [repository('web')] });
      const ran = await askSkill(h);
      expect(h.worker().turn.requireChange).toBe(true);
      h.worker().say({ type: 'notFound', searched: ['web'] });
      await flush();
      return { h, ...ran, question: questionOf(h, ran.conversationId) };
    };

    it('asks the user, naming where it looked', async () => {
      const { h, turnId, question } = await notFound();
      expect(h.turn(turnId).state).toBe('waiting');
      expect(question.text).toBe('No branch or commits mention NW-1 in web');
      expect(question.repoQuestion).toMatchObject({
        kind: 'notFound',
        issueKey: 'NW-1',
        searched: ['web'],
      });
    });

    it('fails a rule’s turn instead, so no draft waits for review', async () => {
      const h = chatHarness({ repositories: [repository('web')] });
      h.issue('NW-1');
      h.skills.push(CODE_SKILL);
      const { turnId } = h.asks.runSkill({
        skillId: CODE_SKILL.id,
        issueKey: 'NW-1',
        origin: { kind: 'rule', ruleId: 'r1' },
      });
      await flush();
      expect(h.worker().turn.askWhenUnsure).toBe(false);
      h.worker().say({ type: 'notFound', searched: ['web'] });
      await flush();
      expect(h.turn(turnId)).toMatchObject({
        state: 'failed',
        reason: 'no-change',
        error: 'No branch or commits mention NW-1 in web.',
      });
    });

    it('skipping cancels the turn and keeps what the chat reads', async () => {
      const { h, conversationId, turnId, question } = await notFound();
      const before = h.repo.get(conversationId)?.repos;
      h.questions.skip(question.id);
      await flush();
      expect(h.turn(turnId).state).toBe('cancelled');
      expect(h.repo.get(conversationId)?.repos).toEqual(before);
      expect(h.workers).toHaveLength(1);
      expect(h.repo.message(question.id)?.repoQuestion?.answer).toEqual({
        kind: 'skipped',
      });
    });

    it('retrying takes the question away and looks again', async () => {
      const { h, conversationId, turnId, question } = await notFound();
      h.questions.retry(question.id);
      expect(h.repo.message(question.id)).toBeNull();
      await flush();
      expect(h.workers).toHaveLength(2);
      expect(h.turn(turnId).state).toBe('running');

      h.worker().say({ type: 'notFound', searched: ['web'] });
      await flush();
      expect(questionOf(h, conversationId).id).not.toBe(question.id);
      expect(h.turn(turnId).state).toBe('waiting');
    });

    it('doesn’t retry a turn already going', async () => {
      const { h, question } = await notFound();
      h.questions.retry(question.id);
      await flush();
      expect(() => h.questions.retry(question.id)).toThrow(
        'That question was deleted.',
      );
    });
  });

  it('won’t answer a question that’s gone', () => {
    const h = chatHarness();
    expect(() => h.questions.skip('nope')).toThrow(
      'That question was deleted.',
    );
  });
});

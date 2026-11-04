// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { chatHarness, flush, MockRecipe, RICH_FIELD } from './harness';

/** An answer in an issue's chat, its draft waiting for the given target. */
async function waitingDraft(target = MockRecipe().target) {
  const h = chatHarness();
  h.issue('NW-1');
  h.fields.push(RICH_FIELD);
  h.recipes.push(MockRecipe({ target }));
  const { conversationId } = h.asks.runRecipe({
    recipeId: 'recipe-1',
    issueKey: 'NW-1',
  });
  await flush();
  h.worker().answer('**Steps**');
  const message = h.repo.messages(conversationId).at(-1)!;
  return { h, conversationId, message };
}

describe('a draft', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reaches nothing until it’s applied', async () => {
    const { h, message } = await waitingDraft();
    expect(message.draft?.state).toBe('draft');
    expect(h.written).toEqual([]);
  });

  it('runs headless without an undo step: a rule or MCP applying it', async () => {
    const { h, message } = await waitingDraft();
    h.drafts.apply({ messageId: message.id }, false);

    expect(h.undo.labels).toEqual([]);
    expect(h.written).toEqual([
      {
        mutation: 'issueCommentAdd',
        params: expect.objectContaining({ key: 'NW-1' }),
      },
    ]);
    expect(h.repo.message(message.id)?.draft).toMatchObject({
      state: 'posted',
      text: '**Steps**',
    });
    expect(h.changes.at(-1)).toContainEqual(topics.conversations());
  });

  it('is one undo step from a window: undo takes the post back and the draft returns', async () => {
    const { h, message } = await waitingDraft();
    h.drafts.apply({ messageId: message.id }, true);
    expect(h.undo.labels).toEqual(['Post Assistant draft as comment on NW-1']);
    expect(h.written).toHaveLength(1);
    expect(h.repo.message(message.id)?.draft?.state).toBe('posted');

    h.undo.undo();

    expect(h.written).toEqual([]);
    expect(h.repo.message(message.id)?.draft?.state).toBe('draft');
  });

  it('is applied once: a second ask does nothing', async () => {
    const { h, message } = await waitingDraft();
    h.drafts.apply({ messageId: message.id }, false);
    h.drafts.apply({ messageId: message.id }, false);
    expect(h.written).toHaveLength(1);
  });

  it('takes the user’s edit', async () => {
    const { h, message } = await waitingDraft();
    h.drafts.apply({ messageId: message.id, text: 'Edited' }, false);
    expect(h.repo.message(message.id)?.draft?.text).toBe('Edited');
  });

  it('saves to the description', async () => {
    const { h, message } = await waitingDraft({ kind: 'description' });
    h.drafts.apply({ messageId: message.id }, true);
    expect(h.written[0]).toMatchObject({
      mutation: 'issueSetField',
      params: { key: 'NW-1', field: 'description' },
    });
    expect(h.undo.labels).toEqual([
      'Save Assistant draft as description of NW-1',
    ]);
    expect(h.repo.message(message.id)?.draft?.state).toBe('saved');
  });

  it('saves to a field by its id', async () => {
    const { h, message } = await waitingDraft({
      kind: 'field',
      fieldId: RICH_FIELD.id,
      fieldName: RICH_FIELD.name,
    });
    h.drafts.apply({ messageId: message.id }, true);
    expect(h.written[0]).toMatchObject({
      params: { field: RICH_FIELD.id },
    });
    expect(h.undo.labels).toEqual([
      'Save Assistant draft as Testing instructions of NW-1',
    ]);
  });

  it('refuses an empty text', async () => {
    const { h, message } = await waitingDraft();
    expect(() =>
      h.drafts.apply({ messageId: message.id, text: '   ' }, false),
    ).toThrow('The draft is empty.');
    expect(h.repo.message(message.id)?.draft?.state).toBe('draft');
  });

  it('posts a plain answer as a comment on the chat’s one issue only', async () => {
    const h = chatHarness();
    h.issue('NW-1');
    const issue = h.asks.start({ tags: ['NW-1'], text: 'Why?' });
    await flush();
    h.worker().answer('Because');
    h.drafts.postAnswer(h.repo.messages(issue.conversationId).at(-1)!.id, true);
    expect(h.written).toEqual([
      {
        mutation: 'issueCommentAdd',
        params: { key: 'NW-1', body: 'Because' },
      },
    ]);
    expect(h.undo.labels).toEqual(['write']);

    await flush();
    const general = h.asks.start({ text: 'Why?' });
    await flush();
    h.worker().answer('Because');
    expect(() =>
      h.drafts.postAnswer(
        h.repo.messages(general.conversationId).at(-1)!.id,
        true,
      ),
    ).toThrow('Tag the issue to post to');
    expect(h.written).toHaveLength(1);
  });
});

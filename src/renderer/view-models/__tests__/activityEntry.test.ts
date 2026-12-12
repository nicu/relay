import { describe, expect, it } from 'vitest';
import { MockInboxEvent } from '../../../test/mocks/inbox.mock';
import { MockIssueComment } from '../../../test/mocks/models.mock';
import {
  acceptedEntryView,
  commentEntryView,
  commentFindText,
  commentIdOf,
  eventEntryView,
  textChangeView,
} from '../activityEntry';

const NOW = Date.UTC(2026, 9, 5);
const openUrl = () => undefined;
const comment = (over = {}) =>
  MockIssueComment({ createdAt: NOW, updatedAt: NOW, ...over });

describe('commentIdOf', () => {
  it('reads a stored comment’s id', () => {
    const entry = { kind: 'comment', comment: comment({ id: 'c1' }) } as const;
    expect(commentIdOf(entry)).toBe('c1');
  });

  it('has none on the Assistant’s work', () => {
    const event = {
      kind: 'suggested',
      at: NOW,
      fieldName: 'Summary',
    } as never;
    expect(commentIdOf({ kind: 'assistant', event })).toBeNull();
  });
});

describe('textChangeView', () => {
  const change = { text: 'changed Description' };

  it('counts a set field’s lines and shows its text', () => {
    const view = textChangeView({
      ...change,
      how: 'set',
      from: '',
      to: 'one\ntwo',
    });
    expect(view.count).toEqual({ added: 2, unit: 'line' });
    expect(view.body).toEqual({ kind: 'text', text: 'one\ntwo' });
  });

  it('strikes through a cleared field’s whole text', () => {
    const view = textChangeView({
      ...change,
      how: 'cleared',
      from: 'gone',
      to: '',
    });
    expect(view.count).toEqual({ removed: 1, unit: 'line' });
    expect(view.body).toEqual({
      kind: 'diff',
      runs: [{ text: 'gone', op: 'del' }],
    });
  });

  it('counts a changed field’s words', () => {
    const view = textChangeView({
      ...change,
      how: 'changed',
      from: 'a b',
      to: 'a c',
    });
    expect(view.count).toEqual({ added: 1, removed: 1 });
    expect(view.body).toMatchObject({ kind: 'diff' });
  });
});

describe('commentFindText', () => {
  it('has the row’s words: who, and the body as plain text', () => {
    const text = commentFindText(
      comment({
        author: { id: 'p', name: 'Priya Shah' },
        body: 'Moved **back** to [review](https://x.test)',
      }),
    );
    expect(text).toBe('Priya Shah commented Moved back to review');
  });

  it('says You for the user’s own', () => {
    expect(commentFindText(comment({ body: 'Done' }), true)).toBe(
      'You commented Done',
    );
  });
});

describe('commentEntryView', () => {
  const view = (over = {}, mine = false) =>
    commentEntryView(
      { kind: 'comment', comment: comment(over), mine },
      NOW,
      openUrl,
    );

  it('says You on your own comment', () => {
    expect(view({}, true).actor).toBe('You');
  });

  it('keeps your name for the avatar, so its initials are yours, not YO', () => {
    const own = view({ author: { id: 'me', name: 'Alex Morgan' } }, true);
    expect(own.actor).toBe('You');
    expect(own.avatarName).toBe('Alex Morgan');
  });

  it('counts as edited only a minute after posting', () => {
    expect(view({ updatedAt: NOW + 59_000 }).edited).toBe(false);
    expect(view({ updatedAt: NOW + 60_000 }).edited).toBe(true);
  });
});

describe('eventEntryView', () => {
  const event = MockInboxEvent({ at: NOW, body: 'Plain text' });

  it('draws a comment event’s stored comment, not its plain text', () => {
    const view = eventEntryView(
      { kind: 'event', event, comment: comment({ body: 'Stored' }) },
      null,
      NOW,
      openUrl,
    );
    expect(view.body).toMatchObject({ kind: 'markdown', text: 'Stored' });
    expect(view.menuLabel).toBe('Comment options');
  });

  it('falls back on the event’s text', () => {
    const view = eventEntryView({ kind: 'event', event }, null, NOW, openUrl);
    expect(view.body).toEqual({ kind: 'text', text: 'Plain text' });
    expect(view.menuLabel).toBe('Event options');
  });

  it('puts a prose change’s diff first', () => {
    const body = { kind: 'text', text: 'New' } as const;
    const textChange = {
      text: 'set Description',
      how: 'set',
      from: '',
      to: 'New',
      count: { added: 1 },
      body,
    } as const;
    const view = eventEntryView(
      { kind: 'event', event },
      textChange,
      NOW,
      openUrl,
    );
    expect(view).toMatchObject({ text: 'set Description', body });
  });
});

describe('acceptedEntryView', () => {
  it('says which field took the text', () => {
    expect(acceptedEntryView('Description', undefined).text).toBe(
      'accepted Description from Assistant',
    );
  });
});

import { describe, expect, it } from 'vitest';
import { MockInboxEvent } from '../../test/mocks/inbox.mock';
import { MockDraftBasis } from '../../test/mocks/src/shared/assistant.mock';
import { MockFieldSuggestion } from '../../test/mocks/src/shared/field-suggestions.mock';
import { MockIssueRichField } from '../../test/mocks/src/shared/rich-fields.mock';
import {
  fieldStates,
  lastFieldEdit,
  suggestionMeta,
} from '../field-suggestions';

const NOW = Date.UTC(2026, 9, 5, 12);
const DAY = 24 * 60 * 60_000;

describe('lastFieldEdit', () => {
  it('finds the newest change to the field, by id or by name', () => {
    const older = MockInboxEvent({
      type: 'field',
      field: 'Description',
      at: 1,
    });
    const newer = MockInboxEvent({
      type: 'field',
      field: 'description',
      at: 2,
    });
    const other = MockInboxEvent({ type: 'comment', at: 3 });
    expect(
      lastFieldEdit([older, newer, other], 'description', 'Description'),
    ).toBe(newer);
    const byId = MockInboxEvent({ type: 'field', fieldId: 'customfield_1' });
    expect(lastFieldEdit([byId], 'customfield_1', 'Notes')).toBe(byId);
    expect(lastFieldEdit([other], 'description', 'Description')).toBeNull();
  });
});

describe('suggestionMeta', () => {
  it('says what it rests on, then its age', () => {
    const basis = MockDraftBasis({ files: [], commits: ['a1', 'b2'] });
    expect(suggestionMeta(basis, NOW - 2 * DAY, NOW)).toBe(
      'based on 2 commits · 2d',
    );
    expect(suggestionMeta(undefined, NOW, NOW)).toBe('now');
  });
});

describe('fieldStates', () => {
  it('says who edited a field, that it’s empty, or that a suggestion waits', () => {
    const states = fieldStates({
      description: 'Some text',
      fields: [
        MockIssueRichField({ id: 'customfield_1', name: 'Notes', text: '' }),
        MockIssueRichField({ id: 'customfield_2', name: 'Steps', text: '' }),
      ],
      suggestions: [MockFieldSuggestion({ field: 'customfield_2' })],
      activity: [
        MockInboxEvent({
          type: 'field',
          field: 'Description',
          at: NOW - 2 * DAY,
          actor: { name: 'Andrei' } as never,
        }),
      ],
      now: NOW,
    });
    expect(states).toEqual([
      {
        field: 'description',
        name: 'Description',
        state: 'full',
        note: 'Andrei · 2d',
      },
      { field: 'customfield_1', name: 'Notes', state: 'empty', note: 'empty' },
      { field: 'customfield_2', name: 'Steps', state: 'suggestion' },
    ]);
  });

  it('says it has text when history doesn’t say who', () => {
    const [description] = fieldStates({
      description: 'Text',
      fields: [],
      suggestions: [],
      activity: [],
      now: NOW,
    });
    expect(description.note).toBe('has text');
  });
});

import { describe, expect, it } from 'vitest';
import {
  checkPluginAnswers,
  pluginAsksOf,
  pluginFormValues,
  type PluginFormField,
} from '../forms';

describe('pluginAsksOf', () => {
  it('reads a command’s asks, every kind of field', () => {
    const asks = pluginAsksOf({
      asks: {
        title: 'Follow up on PAY-12',
        submit: 'Follow up',
        fields: [
          { key: 'note', label: 'Note', type: 'multiline', required: true },
          {
            key: 'kind',
            label: 'Kind',
            type: 'choice',
            options: [{ value: 'q', label: 'Question' }],
            default: 'q',
          },
          { key: 'label', label: 'Label it', type: 'toggle', default: true },
          { key: 'due', label: 'Due', type: 'date', default: '2026-11-20' },
          { key: 'related', label: 'Related', type: 'issue' },
          { key: 'handTo', label: 'Hand to', type: 'person' },
          {
            key: 'title',
            label: 'Title',
            type: 'text',
            placeholder: 'A title',
          },
        ],
        errors: { note: 'Say what’s needed.', nope: 'dropped' },
      },
    });
    expect(asks?.title).toBe('Follow up on PAY-12');
    expect(asks?.submit).toBe('Follow up');
    expect(asks?.fields.map((field) => field.type)).toEqual([
      'multiline',
      'choice',
      'toggle',
      'date',
      'issue',
      'person',
      'text',
    ]);
    expect(asks?.errors).toEqual({ note: 'Say what’s needed.' });
  });

  it('is null for anything that asks nothing', () => {
    expect(pluginAsksOf({ added: 2 })).toBeNull();
    expect(pluginAsksOf('text')).toBeNull();
    expect(pluginAsksOf({ asks: { fields: [] } })).toBeNull();
  });

  it('drops fields it can’t draw, and repeats', () => {
    const asks = pluginAsksOf({
      asks: {
        fields: [
          { key: 'a', label: 'A', type: 'html' },
          { key: 'Bad key', label: 'B', type: 'text' },
          { key: 'c', label: 'C', type: 'choice', options: [] },
          { key: 'd', label: 'D', type: 'text' },
          { key: 'd', label: 'D again', type: 'text' },
          { key: 'e', label: 'E', type: 'issue', default: 'not a key' },
        ],
      },
    });
    expect(asks?.fields).toEqual([
      { key: 'd', label: 'D', type: 'text' },
      { key: 'e', label: 'E', type: 'issue' },
    ]);
    expect(asks?.title).toBe('A few details');
    expect(asks?.submit).toBe('Continue');
  });
});

const fields: PluginFormField[] = [
  { key: 'note', label: 'Note', type: 'multiline', required: true },
  {
    key: 'kind',
    label: 'Kind',
    type: 'choice',
    options: [{ value: 'q', label: 'Question' }],
  },
  { key: 'label', label: 'Label it', type: 'toggle', default: true },
  { key: 'due', label: 'Due', type: 'date' },
  { key: 'related', label: 'Related', type: 'issue' },
];

describe('answers', () => {
  it('start from what was typed, else the defaults', () => {
    expect(pluginFormValues(fields, { note: 'Typed' })).toEqual({
      note: 'Typed',
      kind: '',
      label: true,
      due: '',
      related: '',
    });
  });

  it('say what’s missing or malformed, by field', () => {
    expect(
      checkPluginAnswers(fields, {
        note: '  ',
        kind: 'x',
        due: 'tomorrow',
        related: 'pay 12',
      }).errors,
    ).toEqual({
      note: 'Note is required.',
      kind: 'Kind has no choice x.',
      due: 'Due is a date.',
      related: 'Related is an issue key.',
    });
  });

  it('keep only the fields asked, trimmed', () => {
    expect(
      checkPluginAnswers(fields, {
        note: ' Check it ',
        label: false,
        due: '2026-11-20',
        related: 'PAY-12',
        extra: 'dropped',
      }),
    ).toEqual({
      answers: {
        note: 'Check it',
        kind: '',
        label: false,
        due: '2026-11-20',
        related: 'PAY-12',
      },
      errors: {},
    });
  });
});

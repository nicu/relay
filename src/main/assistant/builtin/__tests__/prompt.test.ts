// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  asksForTheIssue,
  toChatHistory,
  toFunctions,
  toGbnfSchema,
  withoutNulls,
} from '../prompt';

describe('the AI SDK’s prompt as node-llama-cpp’s history', () => {
  it('keeps the turns, and gives each tool call its result', () => {
    expect(
      toChatHistory([
        { role: 'system', content: 'You help with Jira.' },
        {
          role: 'user',
          content: [{ type: 'text', text: 'Status of PAY-12?' }],
        },
        {
          role: 'assistant',
          content: [
            { type: 'text', text: 'Reading it.' },
            {
              type: 'tool-call',
              toolCallId: 'a',
              toolName: 'get_issue',
              input: { key: 'PAY-12' },
            },
          ],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: 'a',
              toolName: 'get_issue',
              output: { type: 'json', value: { status: 'In review' } },
            },
          ],
        },
      ]),
    ).toEqual([
      { type: 'system', text: 'You help with Jira.' },
      { type: 'user', text: 'Status of PAY-12?' },
      {
        type: 'model',
        response: [
          'Reading it.',
          {
            type: 'functionCall',
            name: 'get_issue',
            params: { key: 'PAY-12' },
            result: { status: 'In review' },
          },
        ],
      },
    ]);
  });

  it('makes one model response of assistant messages in a row', () => {
    const history = toChatHistory([
      { role: 'user', content: [{ type: 'text', text: 'Hi' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'One.' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'Two.' }] },
    ]);
    expect(history.at(-1)).toEqual({
      type: 'model',
      response: ['One.', 'Two.'],
    });
  });
});

describe('a tool’s schema as a grammar can enforce it', () => {
  it('lets optional properties be null, and keeps what it can enforce', () => {
    expect(
      toGbnfSchema({
        type: 'object',
        $schema: 'http://json-schema.org/draft-07/schema#',
        properties: {
          text: { type: 'string', minLength: 1, pattern: '^.+$' },
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 8 },
        },
        required: ['text'],
        additionalProperties: false,
      }),
    ).toEqual({
      type: 'object',
      properties: {
        text: { type: 'string', minLength: 1 },
        limit: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
      },
    });
  });

  it('turns anyOf and type lists into alternatives', () => {
    expect(
      toGbnfSchema({ anyOf: [{ type: 'string' }, { enum: ['a', 'b'] }] }),
    ).toEqual({ oneOf: [{ type: 'string' }, { enum: ['a', 'b'] }] });
    expect(toGbnfSchema({ type: ['string', 'null'] })).toEqual({
      oneOf: [{ type: 'string' }, { type: 'null' }],
    });
  });

  it('takes any value where the schema says nothing it can use', () => {
    expect(toGbnfSchema(true)).toEqual({
      type: ['string', 'number', 'boolean', 'null'],
    });
    expect(toGbnfSchema({ type: 'object' })).toEqual({
      type: 'object',
      properties: {},
      additionalProperties: true,
    });
  });

  it('offers only function tools, and none when there are none', () => {
    expect(toFunctions(undefined)).toBeUndefined();
    expect(
      toFunctions([
        {
          type: 'function',
          name: 'get_issue',
          description: 'One issue',
          inputSchema: {
            type: 'object',
            properties: { key: { type: 'string' } },
            required: ['key'],
          },
        } as never,
      ]),
    ).toEqual({
      get_issue: {
        description: 'One issue',
        params: {
          type: 'object',
          properties: { key: { type: 'string' } },
        },
      },
    });
  });

  it('drops the nulls the grammar wrote before the tool sees them', () => {
    expect(
      withoutNulls({ text: 'blocked', limit: null, filter: { by: null } }),
    ).toEqual({ text: 'blocked', filter: {} });
  });
});

describe('an answer that asks for the issue it was given', () => {
  it.each([
    'Please provide me with the Jira issue key you would like me to summarize.',
    'Please provide the Jira issue key you would like me to write steps to reproduce for.',
    'What is the issue you would like me to summarize? Please provide the issue key or a search query.',
    'Which issue do you mean?',
  ])('%s', (text) => {
    expect(asksForTheIssue(text, 'NW-118')).toBe(true);
  });

  it('is not an answer, a long one, or one with no issue given', () => {
    expect(
      asksForTheIssue(
        'NW-118 is about price list errors; Priya asked Alex to check the copy.',
        'NW-118',
      ),
    ).toBe(false);
    expect(asksForTheIssue(`Which issue ${'x'.repeat(400)}`, 'NW-118')).toBe(
      false,
    );
    expect(asksForTheIssue('Please provide the issue key.', null)).toBe(false);
  });
});

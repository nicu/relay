// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { gemma4ToolResponses } from '../model';

describe('Gemma 4’s chat', () => {
  it('gives a tool’s result back in the tokens the model was trained on', async () => {
    const runtime = await import('node-llama-cpp');
    const { contextText } = gemma4ToolResponses(runtime).generateContextState({
      chatHistory: [
        { type: 'user', text: 'Anything about openapi-typescript?' },
        {
          type: 'model',
          response: [
            {
              type: 'functionCall',
              name: 'search_issues',
              params: { query: 'openapi-typescript' },
              result: 'No issues found.',
            },
          ],
        },
      ],
    });
    const text = contextText.toString();
    expect(text).toContain(
      '<|tool_response>response:search_issues{value:"No issues found."}<tool_response|>',
    );
    expect(text).not.toContain('</tool_response>');
    // Still without thinking first.
    expect(text).not.toContain('<|think|>');
  });
});

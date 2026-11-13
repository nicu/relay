import { describe, expect, it } from 'vitest';
import { mcpConfigSnippet, mcpServerName } from '../mcp';

describe('A client’s config names the account it reaches', () => {
  it('names the server after the site', () => {
    expect(mcpServerName('work.atlassian.net')).toBe('relay-work');
    expect(mcpServerName('Side-Co.atlassian.net')).toBe('relay-side-co');
    expect(mcpServerName('127.0.0.1:8080')).toBe('relay-127');
    expect(mcpServerName(undefined)).toBe('relay');
  });

  it('uses that name in every kind of config', () => {
    const input = { port: 47824, token: 't', name: 'relay-work' };
    expect(mcpConfigSnippet({ ...input, kind: 'claude-code' })).toContain(
      'claude mcp add --transport http relay-work ',
    );
    expect(mcpConfigSnippet({ ...input, kind: 'codex' })).toContain(
      '[mcp_servers.relay-work]',
    );
    for (const kind of ['claude-desktop', 'cursor'] as const)
      expect(
        Object.keys(
          JSON.parse(mcpConfigSnippet({ ...input, kind })).mcpServers,
        ),
      ).toEqual(['relay-work']);
  });
});

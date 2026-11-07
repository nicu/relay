// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Client } from 'jira.js/core';
import { withoutBulkChecks } from '../client';

vi.mock('electron', () => {
  throw new Error('The Jira module must not import electron.');
});

const schema = { safeParse: vi.fn() };

function sent(url: string) {
  const core = { sendRequest: vi.fn(async (request: unknown) => request) };
  const client = withoutBulkChecks(core as unknown as Client);
  void client.sendRequest({ url, method: 'GET', schema } as never);
  return core.sendRequest.mock.calls[0][0] as { schema?: unknown };
}

describe('the bulk issue reads', () => {
  it('skip the schema check: search pages, bulkfetch, comments, changelog', () => {
    for (const url of [
      '/rest/api/3/search/jql',
      '/rest/api/3/issue/bulkfetch',
      '/rest/api/3/issue/NW-1/comment',
      '/rest/api/3/issue/10042/changelog',
    ]) {
      expect(sent(url).schema, url).toBeUndefined();
    }
  });

  it('keep it everywhere else', () => {
    for (const url of [
      '/rest/api/3/issue/NW-1',
      '/rest/api/3/issue/NW-1/comment/100',
      '/rest/api/3/issue/NW-1/transitions',
      '/rest/api/3/myself',
      '/rest/api/3/search/approximate-count',
    ]) {
      expect(sent(url).schema, url).toBe(schema);
    }
  });
});

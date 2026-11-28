// What Jira holds and was asked, read from the fake: plain functions with no
// Playwright, so the app without a window (src/test/app.ts) reads Jira as
// the end-to-end tests do.

import { API } from './routes';
import type { FakeJira, Received } from './server';

/** The issue read again after `write` landed: the refresh after a push. */
export const refreshAfter = (jira: FakeJira, key: string, write: Received) =>
  jira.request({
    method: 'POST',
    path: `${API}/issue/bulkfetch`,
    where: (read) =>
      jira.requests.indexOf(read) > jira.requests.indexOf(write) &&
      (
        (read.body as { issueIdsOrKeys?: string[] }).issueIdsOrKeys ?? []
      ).includes(key),
  });

/** What Jira holds for an issue now. */
export const inJira = (jira: FakeJira, key: string) => {
  const issue = jira.state.issues.get(key);
  if (!issue) throw new Error(`Jira has no ${key}.`);
  return issue;
};

/** What the app asked Jira to change, in order: its writes, not its reads. */
export const writes = (jira: FakeJira) =>
  jira.requests.filter(
    (request) =>
      request.method !== 'GET' && request.path !== `${API}/issue/bulkfetch`,
  );

/** Jira's rich text for one plain paragraph, as the editor sends it. */
export const paragraph = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** The words of each comment Jira has on an issue, oldest first. */
export const thread = (jira: FakeJira, key: string) =>
  inJira(jira, key).comments.map((one) =>
    JSON.stringify(one.body)
      .match(/"text":"([^"]*)"/g)
      ?.map((t) => t.slice(8, -1))
      .join(''),
  );

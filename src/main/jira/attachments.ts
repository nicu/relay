// Reading an attachment's bytes beyond what jira.js wraps: a range of them,
// for a video that plays while it downloads (attachments/videos.ts).

import type { JiraClient } from './client';
import { takeBody } from './requests';

/** A response whose body is left for the caller to read. */
export type BodyResponse = Response & { body: ReadableStream<Uint8Array> };

/**
 * Bytes `start`-`end` of an attachment: Jira's response, its body unread.
 * jira.js's getAttachmentContent takes no headers, so this is the same
 * request through the client's `sendRequest` with a `Range` header; auth,
 * token refresh and retries stay jira.js's (`takeBody` only takes the
 * body). Null when no response came through.
 */
export async function fetchAttachmentRange(
  client: JiraClient,
  id: string,
  start: number,
  end: number,
  signal: AbortSignal,
): Promise<BodyResponse | null> {
  const taken: { response?: BodyResponse } = {};
  await takeBody(
    `/attachment/content/${id}`,
    (response) => {
      taken.response = response;
    },
    () =>
      client.sendRequest<unknown>({
        url: `/rest/api/3/attachment/content/${encodeURIComponent(id)}`,
        searchParams: { redirect: false },
        headers: { Range: `bytes=${start}-${end}` },
        signal,
      }),
  );
  return taken.response ?? null;
}

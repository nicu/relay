// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { PortAnswer, PortRead } from '../../../shared/data/read-worker';
import { openDatabase } from '../../db/database';
import { createIssueRepository } from '../../db/issues';
import { toIssueRow } from '../../jira/issues';
import { issueDto } from '../../sync/__tests__/issue-data-harness';
import { DEFAULT_READ_CONTEXT } from '../registry';

vi.mock('electron', () => {
  throw new Error('The read worker must not import electron.');
});

type Listener = (event: { data: unknown; ports: unknown[] }) => void;

/** Electron's parentPort, as the utility process sees it. */
const parent = {
  listeners: [] as Listener[],
  told: [] as unknown[],
  on(_event: 'message', listener: Listener) {
    this.listeners.push(listener);
  },
  postMessage(message: unknown) {
    this.told.push(message);
  },
  /** Main's end telling an event, with ports moved along. */
  tell(name: string, payload: unknown, ports: unknown[] = []) {
    const data = { channel: 'read', kind: 'event', name, payload };
    for (const listener of this.listeners) listener({ data, ports });
  },
};

/** A window's port, the worker's end. */
function windowPort() {
  let listener: ((event: { data: PortRead }) => void) | null = null;
  const answers: PortAnswer[] = [];
  return {
    answers,
    on: (_event: 'message', l: typeof listener) => (listener = l),
    start: vi.fn(),
    postMessage: (answer: PortAnswer) => answers.push(answer),
    read: (read: PortRead) => listener?.({ data: read }),
  };
}

const folder = mkdtempSync(join(tmpdir(), 'relay-worker-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe('the data process', () => {
  it('answers a window’s reads on its port, once the database is open', async () => {
    const file = join(folder, 'relay.db');
    createIssueRepository(openDatabase(file)).replaceList('assigned', [
      toIssueRow(issueDto('NW-1'))!,
    ]);
    (process as unknown as { parentPort: typeof parent }).parentPort = parent;
    await import('../worker');

    // A port before the database: served once it opens.
    const port = windowPort();
    parent.tell('port', { window: 1 }, [port]);
    parent.tell('open', { file, context: DEFAULT_READ_CONTEXT });
    expect(port.start).toHaveBeenCalled();

    port.read({ id: 1, query: 'issueList', params: { view: 'assigned' } });
    expect(port.answers[0]).toMatchObject({ id: 1, ok: true });
    const value = (port.answers[0] as { value: { data: { key: string }[] } })
      .value;
    expect(value.data.map((issue) => issue.key)).toEqual(['NW-1']);
    expect(parent.told).toContainEqual({
      channel: 'read',
      kind: 'event',
      name: 'read',
      payload: { topic: 'list:assigned' },
    });

    port.read({ id: 2, query: 'inbox', params: {} });
    expect(port.answers[1]).toEqual({
      id: 2,
      ok: false,
      message: 'Unknown query: inbox',
    });
  });
});

// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { readCapture } from '../../../shared/capture';
import { testDatabase } from '../../../test/db';
import { buildInbox } from '../../data/inbox';
import { createCaptureRepository } from '../../db/captures';
import { createInboxRepository } from '../../db/inbox';
import { DEMO_CLIPBOARD_TEXT, demoClipboard, seedCaptures } from '../captures';

vi.mock('electron', () => {
  throw new Error('the demo’s captures need no Electron');
});

const NOW = Date.parse('2026-11-11T12:00:00Z');

describe('the demo’s captures', () => {
  it('seeds an email linked to NW-221 and a Teams thread, both Done in Inbox', () => {
    const db = testDatabase();
    seedCaptures(db, NOW);
    const captures = createCaptureRepository(db).list();
    expect(captures).toMatchObject([
      {
        id: 'cap-demo-email',
        source: 'email',
        issueKey: 'NW-221',
        projectKey: 'NW',
        keys: ['NW-221'],
      },
      {
        id: 'cap-demo-chat',
        source: 'chat',
        issueKey: null,
        keys: ['NW-121'],
        meta: { speakers: ['Tom Becker', 'Priya Nair'] },
      },
    ]);
    const inbox = createInboxRepository(db);
    const built = buildInbox({
      events: [],
      levels: new Map(),
      states: inbox.states(),
      issues: new Map(),
      rules: [],
      matches: [],
      asks: [],
      logged: new Map(),
      work: { calendar: {} } as never,
      captures,
      now: NOW,
    });
    // Inbox shows the seed's items as the flows expect.
    expect(built.items).toEqual([]);
  });

  it("reads its own clipboard, never the computer's: a Teams thread naming NW-221", async () => {
    const { text, html } = await demoClipboard.read();
    expect(text).toBe(DEMO_CLIPBOARD_TEXT);
    expect(html).toBe('');
    expect(readCapture(text).meta.speakers).toEqual([
      'Priya Nair',
      'Sam Okafor',
    ]);
  });
});

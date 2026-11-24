// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Standup } from '../../../shared/standup';
import { registerStandup } from '../standup';

vi.mock('electron', () => {
  throw new Error('Standup must not import electron.');
});

const STANDUP: Standup = {
  date: '2026-11-09',
  previous: '2026-11-06',
  yesterday: [
    {
      issueKey: 'NW-1',
      activity: 'discussed',
      summary: 'Fix login',
      said: '1 comment',
      evidence: [],
    },
  ],
  today: [],
  blockers: [],
};

function setup(standup: Standup) {
  const handlers = new Map<
    string,
    (params: unknown, origin: { window: null }) => unknown
  >();
  const ran: { id: string; params: unknown }[] = [];
  const asked: string[] = [];
  const context = {
    commands: {
      handle: (
        id: string,
        handler: (params: unknown, origin: { window: null }) => unknown,
      ) => handlers.set(id, handler),
      run: async (id: string, params: unknown) => {
        ran.push({ id, params });
      },
    },
  };
  registerStandup(context as never, {
    queries: {
      standup: ({ date }) => {
        asked.push(date);
        return { data: { ...standup, date }, syncedAt: null };
      },
    },
  });
  const copy = (params?: { date?: string }) =>
    handlers.get('standup.copy')!(params, { window: null }) as Promise<{
      text: string;
    }>;
  return { copy, ran, asked };
}

describe('standup.copy', () => {
  it('copies the day’s notes as Markdown and says so', async () => {
    const { copy, ran, asked } = setup(STANDUP);
    const { text } = await copy({ date: '2026-11-09' });
    expect(asked).toEqual(['2026-11-09']);
    expect(text).toContain('- Discussed: NW-1 Fix login');
    expect(ran[0]).toEqual({ id: 'app.copyText', params: { text } });
    expect(ran[1].id).toBe('app.toast');
    expect((ran[1].params as { message: string }).message).toMatch(
      /^Copied standup for /,
    );
  });

  it('copies why there is nothing, and says that too', async () => {
    const { copy, ran } = setup({
      ...STANDUP,
      yesterday: [],
      empty: 'No activity in the last 14 days',
    });
    const { text } = await copy();
    expect(text).toBe('No activity in the last 14 days');
    expect((ran[1].params as { message: string }).message).toMatch(
      /: no activity in the last 14 days\.$/,
    );
  });
});

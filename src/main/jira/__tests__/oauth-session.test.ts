// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOAuthSession } from '../sign-in';

vi.mock('electron', () => {
  throw new Error('The OAuth session needs no Electron.');
});

/** What the broker answers, one per call. */
type Answer =
  | { tokens: string }
  | { status: number; body?: Record<string, string> }
  | 'unreachable';

let answers: Answer[] = [];
let sent: string[] = [];

beforeEach(() => {
  answers = [];
  sent = [];
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    sent.push(
      (JSON.parse(String(init.body)) as { refresh_token: string })
        .refresh_token,
    );
    const answer = answers.shift();
    if (!answer || answer === 'unreachable')
      throw new TypeError('fetch failed');
    if ('tokens' in answer)
      return Response.json({
        access_token: `access-${answer.tokens}`,
        refresh_token: `refresh-${answer.tokens}`,
        expires_in: 3600,
      });
    return Response.json(answer.body ?? {}, { status: answer.status });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const session = (
  overrides: Partial<Parameters<typeof createOAuthSession>[0]> = {},
) => {
  const saved: string[] = [];
  const onExpired = vi.fn();
  const oauth = createOAuthSession({
    refreshToken: 'refresh-0',
    onRefreshToken: (next) => saved.push(next),
    onExpired,
    retryDelaysMs: [0, 0, 0],
    ...overrides,
  });
  return { oauth, saved, onExpired };
};

describe('OAuth session', () => {
  it('refreshes once and saves the rotated refresh token', async () => {
    answers = [{ tokens: '1' }];
    const { oauth, saved } = session();

    await expect(
      Promise.all([oauth.accessToken(), oauth.accessToken()]),
    ).resolves.toEqual(['access-1', 'access-1']);
    expect(sent).toEqual(['refresh-0']);
    expect(saved).toEqual(['refresh-1']);
  });

  it('asks again with the same token when a refresh gets no answer', async () => {
    answers = ['unreachable', { status: 502 }, { tokens: '1' }];
    const { oauth, saved, onExpired } = session();

    await expect(oauth.accessToken()).resolves.toBe('access-1');
    expect(sent).toEqual(['refresh-0', 'refresh-0', 'refresh-0']);
    expect(saved).toEqual(['refresh-1']);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('keeps the sign-in when Atlassian stays unreachable', async () => {
    answers = ['unreachable', 'unreachable', 'unreachable', 'unreachable'];
    const { oauth, onExpired } = session();

    await expect(oauth.accessToken()).rejects.toMatchObject({
      code: 'network',
    });
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('keeps the sign-in on a 403 that isn’t invalid_grant', async () => {
    answers = [{ status: 403 }];
    const { oauth, onExpired } = session();

    await expect(oauth.accessToken()).rejects.toMatchObject({
      code: 'unknown',
    });
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('ends the sign-in when Atlassian refuses the grant', async () => {
    answers = [
      {
        status: 403,
        body: {
          error: 'invalid_grant',
          error_description: 'Unknown or invalid refresh token.',
        },
      },
    ];
    const { oauth, onExpired } = session();

    await expect(oauth.accessToken()).rejects.toMatchObject({
      code: 'reauthorize',
    });
    expect(onExpired).toHaveBeenCalledWith(
      expect.objectContaining({ cause: 'Unknown or invalid refresh token.' }),
    );
  });

  it('ends the sign-in when Atlassian calls the refresh token invalid', async () => {
    // What Atlassian answers a revoked token, or a replaced one used late.
    answers = [
      {
        status: 403,
        body: {
          error: 'unauthorized_client',
          error_description: 'refresh_token is invalid',
        },
      },
    ];
    const { oauth, onExpired } = session();

    await expect(oauth.accessToken()).rejects.toMatchObject({
      code: 'reauthorize',
    });
    expect(onExpired).toHaveBeenCalled();
  });

  it('blames the client setup for an unauthorized_client about anything else', async () => {
    answers = [{ status: 401, body: { error: 'unauthorized_client' } }];
    const { oauth, onExpired } = session();

    await expect(oauth.accessToken()).rejects.toMatchObject({
      code: 'invalid-client',
    });
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('keeps a token it couldn’t save and saves it on the next use', async () => {
    answers = [{ tokens: '1' }];
    let locked = true;
    const saved: string[] = [];
    const { oauth } = session({
      onRefreshToken: (next) => {
        if (locked) throw new Error('Keychain locked');
        saved.push(next);
      },
    });

    await expect(oauth.accessToken()).resolves.toBe('access-1');
    expect(saved).toEqual([]);

    locked = false;
    await expect(oauth.accessToken()).resolves.toBe('access-1');
    expect(saved).toEqual(['refresh-1']);
    expect(sent).toEqual(['refresh-0']);
  });

  it('refreshes with the rotated token next time', async () => {
    answers = [{ tokens: '1' }, { tokens: '2' }];
    const { oauth } = session({
      accessToken: 'access-0',
      expiresAt: Date.now() - 1,
    });

    await oauth.accessToken();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * 3600_000);
    await expect(oauth.accessToken()).resolves.toBe('access-2');
    expect(sent).toEqual(['refresh-0', 'refresh-1']);
  });
});

// @vitest-environment node
import http from 'node:http';
import https from 'node:https';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  demoAllows,
  fakeJiraOrigin,
  guardFetch,
  guardNodeHttp,
} from '../network';

describe('the fake Jira the demo may talk to', () => {
  it('is an http(s) address on this machine, as its origin', () => {
    expect(fakeJiraOrigin('http://127.0.0.1:4567/anything')).toBe(
      'http://127.0.0.1:4567',
    );
    expect(fakeJiraOrigin('http://localhost:80')).toBe('http://localhost');
    expect(fakeJiraOrigin('https://[::1]:9000')).toBe('https://[::1]:9000');
  });

  it('is nothing anywhere else, so no setting reaches a real site', () => {
    for (const value of [
      undefined,
      '',
      'not a url',
      'https://northwind.atlassian.net',
      'http://127.0.0.1.example.com:80',
      'file:///etc/passwd',
    ])
      expect(fakeJiraOrigin(value)).toBeNull();
  });
});

describe('what demo mode reaches', () => {
  const allows = demoAllows(['http://127.0.0.1:4567']);

  it('lets through the app’s own files and schemes, and the fake', () => {
    expect(allows('file:///app/index.html')).toBe(true);
    expect(allows('relay-app://bundle/index.html')).toBe(true);
    expect(allows('http://127.0.0.1:4567/rest/api/3/myself')).toBe(true);
  });

  it('refuses every other host, another port on this machine too', () => {
    expect(allows('https://api.github.com/repos')).toBe(false);
    expect(allows('http://127.0.0.1:4568/')).toBe(false);
    expect(allows('wss://example.com/')).toBe(false);
    expect(allows('nonsense')).toBe(false);
  });

  it('can take any port on this machine (a local model)', () => {
    const local = demoAllows(['loopback']);
    expect(local('http://127.0.0.1:9/v1')).toBe(true);
    expect(local('http://localhost:11434/api')).toBe(true);
    expect(local('https://api.anthropic.com/v1')).toBe(false);
  });

  it('turns a refused fetch into the error of a host that isn’t there', async () => {
    const send = vi.fn(() => Promise.resolve(new Response('ok')));
    const guarded = guardFetch(send, allows);
    await expect(guarded('https://api.github.com/')).rejects.toMatchObject({
      message: 'fetch failed',
      cause: { code: 'ENOTFOUND' },
    });
    expect(send).not.toHaveBeenCalled();
    await guarded(new URL('http://127.0.0.1:4567/rest/api/3/myself'));
    expect(send).toHaveBeenCalledWith(
      'http://127.0.0.1:4567/rest/api/3/myself',
      undefined,
    );
  });
});

describe('Node’s own clients', () => {
  const original = { request: http.request, get: http.get, https: https.get };
  afterAll(() => {
    Object.assign(http, { request: original.request, get: original.get });
    Object.assign(https, { get: original.https });
  });

  it('are refused outside what the demo allows', () => {
    guardNodeHttp(demoAllows([]));
    expect(() => https.get('https://api.github.com/')).toThrow(
      expect.objectContaining({ code: 'ENOTFOUND' }),
    );
    expect(() =>
      http.request({ hostname: 'example.com', port: 80, path: '/' }),
    ).toThrow(expect.objectContaining({ code: 'ENOTFOUND' }));
  });
});

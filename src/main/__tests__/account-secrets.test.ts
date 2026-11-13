// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  accountSecrets,
  deleteAccountSecrets,
  seedAccountSecrets,
  type SecretName,
  type Secrets,
} from '../secrets';

function memory(initial: [SecretName, string][] = []) {
  const values = new Map(initial);
  const secrets: Secrets = {
    get: (name) => values.get(name) ?? null,
    set: (name, value) => void values.set(name, value),
    delete: (name) => void values.delete(name),
  };
  return { secrets, names: () => [...values.keys()].sort() };
}

describe('each account’s own Assistant keys and calendar feed', () => {
  it('keeps them apart, and Jira’s and MCP’s as they are named', () => {
    const { secrets } = memory();
    const work = accountSecrets(secrets, 'work');
    const home = accountSecrets(secrets, 'home');
    work.set('assistant.apiKey.anthropic', 'sk-work');
    work.set('calendar.feedUrl', 'https://cal/work.ics');
    work.set('mcp.client.abc', 't-1');
    expect(home.get('assistant.apiKey.anthropic')).toBeNull();
    expect(home.get('calendar.feedUrl')).toBeNull();
    // App-wide: one client, whichever account reads it.
    expect(home.get('mcp.client.abc')).toBe('t-1');
  });

  it('starts each account from the ones shared before, once, without moving them', () => {
    const { secrets } = memory([
      ['assistant.apiKey.openai', 'sk-shared'],
      ['calendar.feedUrl', 'https://cal/me.ics'],
    ]);
    seedAccountSecrets(secrets, 'work');
    seedAccountSecrets(secrets, 'home');
    const work = accountSecrets(secrets, 'work');
    const home = accountSecrets(secrets, 'home');
    expect(work.get('assistant.apiKey.openai')).toBe('sk-shared');
    expect(home.get('calendar.feedUrl')).toBe('https://cal/me.ics');

    // Changed in one, the other keeps its own; seeding again changes nothing.
    work.set('assistant.apiKey.openai', 'sk-work');
    seedAccountSecrets(secrets, 'home');
    expect(home.get('assistant.apiKey.openai')).toBe('sk-shared');
  });

  it('forgets only that account’s on Remove all data', () => {
    const { secrets, names } = memory();
    const work = accountSecrets(secrets, 'work');
    accountSecrets(secrets, 'home').set('calendar.feedUrl', 'h');
    work.set('calendar.feedUrl', 'w');
    work.set('assistant.apiKey', 'k');
    deleteAccountSecrets(work);
    expect(names()).toEqual(['calendar.feedUrl@home']);
  });
});

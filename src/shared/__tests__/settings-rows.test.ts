import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../settings';
import {
  apiKeyNote,
  modelChoice,
  privacyNote,
  toggledDay,
  toggledWorkingDay,
  weekOrder,
  withProvider,
} from '../settings-rows';

const assistant = DEFAULT_PREFERENCES.assistant;

describe('weekOrder', () => {
  it('starts on the week’s first day and wraps', () => {
    expect(weekOrder(1)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(weekOrder(0)[0]).toBe(0);
  });
});

describe('working days', () => {
  it('takes a day out and puts one back in order', () => {
    expect(toggledDay([1, 3], 3)).toEqual([1]);
    expect(toggledDay([1, 3], 2)).toEqual([1, 2, 3]);
  });

  it('never leaves nobody working', () => {
    expect(toggledWorkingDay([3], 3)).toBeNull();
    expect(toggledWorkingDay([3], 4)).toEqual([3, 4]);
  });
});

describe('withProvider', () => {
  it('starts a new provider on its default model, or none', () => {
    const on = { ...assistant, provider: 'off' as const, model: 'mine' };
    expect(withProvider(on, 'anthropic').model).toBeTruthy();
    expect(withProvider(on, 'anthropic').model).not.toBe('mine');
    expect(withProvider(on, 'openai-compatible').model).toBe('');
  });

  it('keeps the model when the provider stays', () => {
    const on = { ...assistant, provider: 'openai' as const, model: 'mine' };
    expect(withProvider(on, 'openai').model).toBe('mine');
  });
});

describe('modelChoice', () => {
  it('asks for a name until the endpoint lists models', () => {
    const choice = modelChoice({ ...assistant, provider: 'openai' }, []);
    expect(choice).toEqual({
      kind: 'typed',
      note: 'Add your API key, then Test to pick from your models.',
    });
  });

  it('keeps a model the endpoint no longer lists, and says so', () => {
    const choice = modelChoice({ ...assistant, model: 'old' }, ['a', 'b']);
    expect(choice).toEqual({
      kind: 'listed',
      models: ['old', 'a', 'b'],
      shown: 'old',
      note: 'Not listed by the endpoint.',
    });
  });

  it('asks to choose while none is picked', () => {
    const choice = modelChoice({ ...assistant, model: '' }, ['a']);
    expect(choice).toMatchObject({ shown: 'Choose a model', models: ['a'] });
  });
});

describe('what leaves the computer', () => {
  it('says nothing does while it’s off or local', () => {
    expect(privacyNote({ ...assistant, provider: 'off' })).toMatch(/^Nothing/);
    expect(
      privacyNote({
        ...assistant,
        provider: 'openai-compatible',
        baseUrl: 'http://localhost:1234/v1',
      }),
    ).toMatch(/stay here/);
  });

  it('names who receives it otherwise', () => {
    expect(privacyNote({ ...assistant, provider: 'anthropic' })).toMatch(
      /go to Anthropic/,
    );
    expect(
      privacyNote({
        ...assistant,
        provider: 'openai-compatible',
        baseUrl: 'https://llm.example.com/v1',
      }),
    ).toMatch(/endpoint above/);
  });

  it('says where each provider’s key comes from', () => {
    expect(apiKeyNote('anthropic')).toMatch(/console\.anthropic\.com/);
    expect(apiKeyNote('openai')).toMatch(/platform\.openai\.com/);
    expect(apiKeyNote('openai-compatible')).toMatch(/Local servers need none/);
  });
});

import { describe, expect, it } from 'vitest';
import { MockConversation } from '../../test/conversations';
import { NEW_CHAT_AFTER_MS, opensOnNewChat } from '../conversations';

const NOW = 1_800_000_000_000;
const HOUR = NEW_CHAT_AFTER_MS;

describe('the Assistant page opening on a new chat', () => {
  it('keeps a chat whose last message is within the hour', () => {
    const chat = {
      conversation: MockConversation({ updatedAt: NOW - 2 * HOUR }),
      last: { role: 'assistant' as const, text: 'Done.', at: NOW - HOUR / 2 },
    };
    expect(opensOnNewChat(chat, NOW)).toBe(false);
  });

  it('starts a new chat once the last message is over an hour old', () => {
    const chat = {
      conversation: MockConversation({ updatedAt: NOW }),
      last: { role: 'user' as const, text: 'Hi', at: NOW - HOUR - 1 },
    };
    expect(opensOnNewChat(chat, NOW)).toBe(true);
  });

  it('goes by when the chat changed while it has no message', () => {
    const fresh = {
      conversation: MockConversation({ updatedAt: NOW - 60_000 }),
    };
    const old = {
      conversation: MockConversation({ updatedAt: NOW - 2 * HOUR }),
    };
    expect(opensOnNewChat(fresh, NOW)).toBe(false);
    expect(opensOnNewChat(old, NOW)).toBe(true);
  });
});

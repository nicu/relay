// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { besideLanes } from '../conversation-engine';
import type { TurnRunner } from '../turn-runner';

// Reproduce runs beside the chat (docs/plans/product-overhaul.md › Phase 7):
// its own lane, so a chat's question never waits behind a browser run.

const lane = (name: string): TurnRunner => ({
  enqueue: vi.fn(() => name),
  stopConversation: vi.fn(),
  activeTurn: vi.fn(() => undefined),
  propose: vi.fn(),
  answerApproval: vi.fn(() => false),
  stopAll: vi.fn(),
});

const ask = (beside?: boolean) =>
  ({
    conversation: { id: 'c' },
    request: { id: 'r' },
    skill: beside === undefined ? null : { id: 's', beside },
    origin: { kind: 'app' },
  }) as never;

describe('lanes beside the chat', () => {
  it('queues a beside skill in its own lane, anything else in the chat’s', () => {
    const chat = lane('chat');
    const beside = lane('beside');
    const runner = besideLanes(chat, beside);
    expect(runner.enqueue(ask(true))).toBe('beside');
    expect(runner.enqueue(ask(false))).toBe('chat');
    expect(runner.enqueue(ask())).toBe('chat');
  });

  it('stops a chat’s turns in both lanes', () => {
    const chat = lane('chat');
    const beside = lane('beside');
    const runner = besideLanes(chat, beside);
    runner.stopConversation('c');
    runner.stopAll();
    expect(chat.stopConversation).toHaveBeenCalledWith('c');
    expect(beside.stopConversation).toHaveBeenCalledWith('c');
    expect(beside.stopAll).toHaveBeenCalled();
  });
});

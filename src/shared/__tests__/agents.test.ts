import { describe, expect, it } from 'vitest';
import {
  AGENT_SCHEMES,
  AGENT_TARGETS,
  agentLabel,
  agentLink,
  isAgentTarget,
  promptCap,
} from '../agents';

const prompt = 'Work on PAY-12: Fix refund + rounding & tax.';

describe('agentLink', () => {
  it('opens Claude Code in Claude Desktop, in the folder', () => {
    expect(
      agentLink('claude-code', {
        prompt,
        folder: '/Users/ana/code/pay',
        claudeCodeIn: 'desktop',
      }),
    ).toBe(
      'claude://code/new?q=Work%20on%20PAY-12%3A%20Fix%20refund%20%2B%20rounding%20%26%20tax.&folder=%2FUsers%2Fana%2Fcode%2Fpay',
    );
  });

  it('opens Claude Code in a terminal, its folder as cwd', () => {
    expect(
      agentLink('claude-code', {
        prompt: 'Hi there',
        folder: '/tmp/pay',
        claudeCodeIn: 'terminal',
      }),
    ).toBe('claude-cli://open?q=Hi%20there&cwd=%2Ftmp%2Fpay');
  });

  it('opens Claude, Codex and ChatGPT with the prompt', () => {
    const input = { prompt: 'Hi there', claudeCodeIn: 'desktop' as const };
    expect(agentLink('claude', input)).toBe(
      'claude://claude.ai/new?q=Hi%20there',
    );
    expect(agentLink('codex', { ...input, folder: '/tmp/pay' })).toBe(
      'codex://new?prompt=Hi%20there&path=%2Ftmp%2Fpay',
    );
    expect(agentLink('chatgpt', input)).toBe(
      'https://chatgpt.com/?q=Hi%20there',
    );
  });

  it('leaves out a folder there is none of, and a space is never a plus', () => {
    const link = agentLink('codex', {
      prompt: 'a b',
      claudeCodeIn: 'desktop',
    });
    expect(link).toBe('codex://new?prompt=a%20b');
    expect(link).not.toContain('+');
  });

  it('uses only the schemes main may hand the system, or https', () => {
    for (const { target } of AGENT_TARGETS) {
      for (const claudeCodeIn of ['desktop', 'terminal'] as const) {
        const { protocol } = new URL(
          agentLink(target, { prompt, folder: '/tmp', claudeCodeIn }),
        );
        expect([...AGENT_SCHEMES, 'https:']).toContain(protocol);
      }
    }
  });
});

describe('promptCap', () => {
  it("keeps to each app's limit", () => {
    expect(promptCap('claude-code', 'terminal')).toBe(5000);
    expect(promptCap('claude-code', 'desktop')).toBe(14_000);
    expect(promptCap('claude', 'terminal')).toBe(14_000);
    expect(promptCap('codex', 'desktop')).toBe(12_000);
    expect(promptCap('chatgpt', 'desktop')).toBe(6000);
  });
});

describe('agent targets', () => {
  it('names each target, and knows what is one', () => {
    expect(agentLabel('codex')).toBe('Codex / ChatGPT');
    expect(isAgentTarget('claude-code')).toBe(true);
    expect(isAgentTarget('cursor')).toBe(false);
    expect(isAgentTarget(undefined)).toBe(false);
  });
});

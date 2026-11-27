import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { canRunCommand, runCommand, useCommandHandler } from '../useCommands';

function Handles({ kind, onNew }: { kind: string; onNew: () => void }) {
  useCommandHandler('automation.new', onNew, true, false, kind);
  return null;
}

describe('a command handled for one kind', () => {
  it('runs only for its kind, or for any when none is named', async () => {
    const rule = vi.fn();
    render(<Handles kind="rule" onNew={rule} />);
    await runCommand('automation.new', { kind: 'skill' });
    expect(rule).not.toHaveBeenCalled();
    expect(canRunCommand('automation.new', { kind: 'skill' })).toBe(false);
    await runCommand('automation.new', { kind: 'rule' });
    await runCommand('automation.new', undefined);
    expect(rule).toHaveBeenCalledTimes(2);
    expect(canRunCommand('automation.new')).toBe(true);
  });
});

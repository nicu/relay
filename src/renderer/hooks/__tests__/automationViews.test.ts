import { describe, expect, it, vi } from 'vitest';
import { useAutomationViews } from '../useAutomationViews';

const run = vi.fn();
vi.mock('../useCommands', () => ({
  runCommand: (...args: unknown[]) => run(...args),
}));

describe('the Automation page’s views', () => {
  it('are Rules, Playbooks and Skills, each its own page to go to', () => {
    const views = useAutomationViews('playbooks');
    expect(views.options.map((option) => option.label)).toEqual([
      'Rules',
      'Playbooks',
      'Skills',
    ]);
    expect(views.value).toBe('playbooks');
    views.onChange('skills');
    expect(run).toHaveBeenCalledWith('nav.skills', undefined);
  });
});

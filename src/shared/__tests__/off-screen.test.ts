import { describe, expect, it } from 'vitest';
import { isOffScreen, projectOfKey, withOffScreen } from '../off-screen';

describe('off screen', () => {
  it('is kept per project, each field once', () => {
    let off = withOffScreen(undefined, 'PAY-995', 'reporter');
    off = withOffScreen(off, 'PAY-12', 'reporter');
    off = withOffScreen(off, 'PAY-12', 'duedate');
    expect(off).toEqual({ PAY: ['reporter', 'duedate'] });
    expect(isOffScreen(off, 'PAY-1', 'reporter')).toBe(true);
    expect(isOffScreen(off, 'NW-1', 'reporter')).toBe(false);
    expect(isOffScreen(undefined, 'PAY-1', 'reporter')).toBe(false);
  });

  it('takes the project from a key with dashes in it', () => {
    expect(projectOfKey('A-B-12')).toBe('A-B');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { MockDayOff } from '../../../test/mocks/src/shared/calendar.mock';
import { setDaysOff } from '../settingsCommands';
import { runCommand } from '../useCommands';

vi.mock('../useCommands', () => ({ runCommand: vi.fn() }));

describe('setDaysOff', () => {
  it('sets the preference, normalized', () => {
    const later = MockDayOff({ start: '2026-02-01', end: '2026-02-03' });
    const swapped = MockDayOff({ start: '2026-01-05', end: '2026-01-02' });
    void setDaysOff([later, swapped, later]);
    expect(runCommand).toHaveBeenCalledWith('settings.set', {
      key: 'daysOff',
      value: [{ start: '2026-01-02', end: '2026-01-05' }, later],
    });
  });
});

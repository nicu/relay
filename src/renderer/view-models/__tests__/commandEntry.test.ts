import { describe, expect, it } from 'vitest';
import { commandOn, MODULES_CORE } from '../../../shared/modules';
import type { MenuEntry } from '../../hooks/useContextMenu';
import { commandEntry, entriesOn } from '../commandEntry';

const run = () => {};
const shown = (id: Parameters<typeof commandOn>[1], params: unknown) =>
  commandOn(MODULES_CORE, id, params);
const labels = (entries: MenuEntry[]) =>
  entries.map((entry) =>
    'label' in entry
      ? entry.label
      : 'header' in entry
        ? `# ${entry.header}`
        : '—',
  );

describe('entriesOn', () => {
  it('leaves out a module’s rows and what that leaves with nothing to set apart', () => {
    const entries: MenuEntry[] = [
      commandEntry('issues.copyKey', run),
      { separator: true },
      { header: 'Automate' },
      commandEntry('rules.forIssue', run),
      { separator: true },
      commandEntry('timers.start', run),
    ];
    expect(labels(entriesOn(entries, shown))).toEqual([
      'Copy key',
      '—',
      'Start timer',
    ]);
  });

  it('keeps a menu as it is when nothing in it is off', () => {
    const entries: MenuEntry[] = [
      { separator: true },
      commandEntry('issues.copyKey', run),
    ];
    expect(entriesOn(entries, shown)).toEqual(entries);
  });

  it('filters a submenu as it opens, at once if it was given at once', () => {
    const [entry] = entriesOn(
      [
        {
          label: 'More',
          run,
          submenu: () => [
            commandEntry('playbooks.pick', run),
            commandEntry('issues.copyLink', run),
          ],
        },
      ],
      shown,
    );
    const submenu = 'label' in entry ? entry.submenu?.() : undefined;
    expect(labels(submenu as MenuEntry[])).toEqual(['Copy link']);
  });
});

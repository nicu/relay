import { describe, expect, it } from 'vitest';
import { STARTER_PLAYBOOKS, type Playbook } from '../playbooks';
import {
  exportFileName,
  importedPlaybooks,
  normalizePlaybook,
  parsePlaybooksFile,
  playbookImportEntries,
  toPlaybooksFile,
} from '../playbooks-file';

// Playbooks' files, as rules' and skills' (docs/plans/playbooks.md ›
// Import and export).

const handBack: Playbook = {
  id: 'hand-back',
  name: 'Hand back',
  description: 'To whoever asked.',
  steps: [
    { id: 's1', action: { kind: 'comment', text: 'Back to you, {key}.' } },
    {
      id: 's2',
      action: { kind: 'move', status: 'In Review' },
      when: { kind: 'assignedToMe' },
      optional: true,
      on: true,
    },
  ],
};

describe('playbooks files', () => {
  it('reads back what it writes', () => {
    const file = toPlaybooksFile([...STARTER_PLAYBOOKS, handBack], new Date(0));
    expect(file).toMatchObject({ app: 'relay', kind: 'playbooks', version: 1 });
    expect(parsePlaybooksFile(JSON.stringify(file))).toEqual([
      ...STARTER_PLAYBOOKS,
      handBack,
    ]);
  });

  it('names the file after one playbook, else the list', () => {
    expect(exportFileName([handBack])).toBe('Hand back.json');
    expect(exportFileName(STARTER_PLAYBOOKS)).toBe('relay-playbooks.json');
  });

  it('says why a file is not one', () => {
    expect(() => parsePlaybooksFile('{')).toThrow('not valid JSON');
    expect(() => parsePlaybooksFile('{"rules": []}')).toThrow(
      'no playbooks in it',
    );
  });

  it('drops what it can’t run: bad ids, unknown steps, repeats', () => {
    expect(normalizePlaybook({ id: 'no spaces allowed', name: 'X' })).toBe(
      null,
    );
    const read = parsePlaybooksFile(
      JSON.stringify([
        {
          id: 'one',
          name: '  ',
          steps: [
            { id: 'a', action: { kind: 'deploy' } },
            { action: { kind: 'assignToMe' }, when: { kind: 'never' } },
            { id: 'c', action: { kind: 'comment', text: '' } },
          ],
          extra: true,
        },
        { id: 'one', name: 'Again', steps: [] },
      ]),
    );
    expect(read).toEqual([
      {
        id: 'one',
        name: 'Untitled playbook',
        steps: [{ id: 's-2', action: { kind: 'assignToMe' } }],
      },
    ]);
  });

  it('marks each against the list: new, replaces, already here', () => {
    const entries = playbookImportEntries(
      [
        handBack,
        { ...STARTER_PLAYBOOKS[0], name: 'Start it' },
        // The same content under another id is already here.
        { ...STARTER_PLAYBOOKS[1], id: 'copy' },
      ],
      STARTER_PLAYBOOKS,
    );
    expect(entries.map((entry) => entry.state)).toEqual([
      'new',
      'replaces',
      'unchanged',
    ]);
  });

  it('imports the chosen ones in place, new ones at the end', () => {
    const renamed = { ...STARTER_PLAYBOOKS[0], name: 'Start it' };
    expect(
      importedPlaybooks(
        STARTER_PLAYBOOKS,
        [renamed, handBack],
        [renamed.id],
      )?.map((one) => one.name),
    ).toEqual(['Start it', 'Ready for review', 'Done']);
    expect(
      importedPlaybooks(STARTER_PLAYBOOKS, [handBack])?.map((one) => one.id),
    ).toEqual(['start-work', 'ready-for-review', 'done', 'hand-back']);
    expect(importedPlaybooks(STARTER_PLAYBOOKS, [handBack], [])).toBe(null);
  });
});

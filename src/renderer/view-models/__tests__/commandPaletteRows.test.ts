import { describe, expect, it } from 'vitest';
import { readPaletteQuery } from '../../../shared/palette';
import { DEFAULT_SKILLS } from '../../../shared/skills';
import {
  MockIssueSearchResult,
  MockIssueStatus,
} from '../../../test/mocks/models.mock';
import {
  commandPaletteRows,
  lookupRow,
  selectionChip,
  type CommandPaletteInput,
} from '../commandPaletteRows';

const input = (
  overrides: Partial<CommandPaletteInput> = {},
): CommandPaletteInput => {
  const query = overrides.query ?? '';
  return {
    query,
    read: readPaletteQuery(query),
    selection: null,
    undo: { canUndo: false, canRedo: false },
    skills: [],
    playbooks: [],
    hasRepositories: false,
    issues: [],
    done: false,
    lookup: null,
    offline: false,
    keysFor: () => ['⌘', 'K'],
    canRun: () => true,
    hasSuggestion: () => false,
    ...overrides,
  };
};

const selected = {
  kinds: ['issue' as const],
  count: 1,
  key: 'APP-1',
  issueKeys: ['APP-1'],
};

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

describe('commandPaletteRows', () => {
  it('gives a selection command a row per entry, each with its params and the issue', () => {
    const rows = commandPaletteRows(
      input({ selection: selected, keysFor: (id) => [String(id)] }),
    );
    const moves = rows.filter((row) =>
      row.id.startsWith('palette:issues.moveToColumn'),
    );
    expect(moves.map((row) => row.label)).toEqual([
      'Move APP-1 to the next column',
      'Move APP-1 to the previous column',
    ]);
    expect(moves.map((row) => row.keys)).toEqual([
      ['issues.moveToColumn#next'],
      ['issues.moveToColumn#previous'],
    ]);
    expect(moves[0].action).toEqual({
      kind: 'run',
      calls: [{ id: 'issues.moveToColumn', params: { key: 'APP-1', step: 1 } }],
    });
  });

  it('lists global commands by themselves, with their keys', () => {
    const rows = commandPaletteRows(input());
    const inbox = rows.find((row) => row.id === 'palette:nav.inbox');
    expect(inbox).toMatchObject({
      section: 'go',
      global: true,
      keys: ['⌘', 'K'],
      action: { kind: 'run', calls: [{ id: 'nav.inbox' }] },
    });
    expect(rows.every((row) => row.section !== 'selection')).toBe(true);
  });

  it('hides commands nothing can run', () => {
    const rows = commandPaletteRows(
      input({ canRun: (id) => id !== 'nav.inbox' }),
    );
    expect(ids(rows)).not.toContain('palette:nav.inbox');
  });

  it('lists the selection’s commands, running once per issue', () => {
    const rows = commandPaletteRows(
      input({
        selection: {
          ...selected,
          count: 2,
          issueKeys: ['APP-1', 'APP-2'],
        },
      }),
    );
    const browser = rows.find(
      (row) => row.id === 'palette:issues.openInBrowser',
    );
    expect(browser?.section).toBe('selection');
    expect(browser?.action).toEqual({
      kind: 'run',
      calls: [
        { id: 'issues.openInBrowser', params: { key: 'APP-1' } },
        { id: 'issues.openInBrowser', params: { key: 'APP-2' } },
      ],
    });
  });

  it('names what Undo would undo, and hides Redo when it can’t', () => {
    const rows = commandPaletteRows(
      input({ undo: { canUndo: true, canRedo: false, undoLabel: 'Close' } }),
    );
    expect(rows.find((row) => row.id === 'palette:app.undo')?.label).toBe(
      'Undo close',
    );
    expect(ids(rows)).not.toContain('palette:app.redo');
  });

  it('offers one row per entry, without keys', () => {
    const rows = commandPaletteRows(input());
    const entries = rows.filter((row) =>
      row.id.startsWith('palette:settings.open#'),
    );
    expect(entries.length).toBeGreaterThan(1);
    expect(entries.every((row) => row.keys.length === 0)).toBe(true);
  });

  it('runs an issue’s skills on it, leaving out code ones without a repo', () => {
    const coded = DEFAULT_SKILLS.find(
      (skill) => skill.scope === 'issue' && skill.needsCode,
    );
    expect(coded).toBeDefined();
    const without = commandPaletteRows(
      input({ selection: selected, skills: DEFAULT_SKILLS }),
    );
    expect(ids(without)).not.toContain(`palette:skill:${coded?.id}`);
    const withRepo = commandPaletteRows(
      input({
        selection: selected,
        skills: DEFAULT_SKILLS,
        hasRepositories: true,
      }),
    );
    const row = withRepo.find((r) => r.id === `palette:skill:${coded?.id}`);
    expect(row?.label).toBe(`${coded?.name} for APP-1`);
    expect(row?.action).toEqual({
      kind: 'run',
      calls: [
        {
          id: 'issues.runSkill',
          params: { key: 'APP-1', skillId: coded?.id },
        },
      ],
    });
  });

  it('adds matching issues while typing, which open', () => {
    const issue = MockIssueSearchResult({
      key: 'APP-7',
      status: MockIssueStatus({ name: 'In review' }),
    });
    const rows = commandPaletteRows(input({ query: 'login', issues: [issue] }));
    expect(rows.find((row) => row.section === 'issues')).toMatchObject({
      id: 'palette:issue:APP-7',
      issueKey: 'APP-7',
      meta: 'In review',
      action: {
        kind: 'run',
        calls: [{ id: 'issues.open', params: { key: 'APP-7' } }],
      },
    });
  });

  it('searches no issues in a commands-only query', () => {
    const rows = commandPaletteRows(
      input({ query: '> login', issues: [MockIssueSearchResult()] }),
    );
    expect(rows.some((row) => row.section === 'issues')).toBe(false);
  });

  it('offers a lookup once nothing stored matches', () => {
    const before = commandPaletteRows(input({ query: 'app-9' }));
    expect(ids(before)).not.toContain('palette:lookup');
    const after = commandPaletteRows(input({ query: 'app-9', done: true }));
    expect(ids(after)).toContain('palette:lookup');
  });

  it('leaves only issues, operators and the Search page with operators typed', () => {
    const rows = commandPaletteRows(input({ query: 'is:', done: true }));
    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.every((row) => ['operators', 'search'].includes(row.section)),
    ).toBe(true);
    expect(ids(rows)).toContain('palette:operator:is:open');
    expect(
      rows.every(
        (row) => row.action.kind !== 'run' || row.id === 'palette:search',
      ),
    ).toBe(true);
  });

  it('offers the Search page on what was typed', () => {
    const rows = commandPaletteRows(input({ query: 'sync diagram' }));
    const search = rows.find((row) => row.id === 'palette:search');
    expect(search?.label).toBe('Search for “sync diagram”');
    expect(search?.action).toEqual({
      kind: 'run',
      calls: [{ id: 'search.open', params: { query: 'sync diagram' } }],
    });
  });

  it('completes an operator in place, leading the list', () => {
    const rows = commandPaletteRows(input({ query: 'is:' }));
    const completing = rows.find((row) => row.action.kind === 'complete');
    expect(completing).toMatchObject({ stay: true, first: true });
  });
});

describe('lookupRow', () => {
  it('offers the lookup', () => {
    expect(lookupRow('app-1', null, false)).toMatchObject({
      label: 'Look up “app-1” in Jira',
      action: { kind: 'lookup', typed: 'app-1' },
    });
  });

  it('does nothing offline, and says so', () => {
    expect(lookupRow('app-1', null, true)).toMatchObject({
      meta: 'Jira is offline',
      action: { kind: 'none' },
    });
  });

  it('says it’s running and does nothing more', () => {
    const lookup = { query: 'app-1', state: 'running' as const, key: 'APP-1' };
    expect(lookupRow('app-1', lookup, false)).toMatchObject({
      label: 'Looking up APP-1…',
      action: { kind: 'none' },
    });
  });

  it('says what went wrong, and can try again', () => {
    const missing = { query: 'x', state: 'missing' as const, key: 'X' };
    expect(lookupRow('x', missing, false).label).toBe(
      'X isn’t in Jira, or you can’t see it',
    );
    const failed = {
      query: 'x',
      state: 'failed' as const,
      key: 'X',
      error: 'Timed out',
    };
    expect(lookupRow('x', failed, false)).toMatchObject({
      label: 'Couldn’t look up X',
      meta: 'Timed out',
      action: { kind: 'lookup', typed: 'x' },
    });
  });

  it('starts over for a new query', () => {
    const old = { query: 'other', state: 'missing' as const, key: 'OTHER' };
    expect(lookupRow('x', old, false).label).toBe('Look up “x” in Jira');
  });
});

describe('selectionChip', () => {
  it('shows nothing without a selection', () => {
    expect(selectionChip(null)).toBeUndefined();
  });

  it('counts several', () => {
    expect(selectionChip({ ...selected, count: 3 })).toEqual({
      text: '3 selected',
    });
  });

  it('names one by its key and title', () => {
    expect(
      selectionChip({ ...selected, title: 'Login fails', type: 'Bug' }),
    ).toMatchObject({ issueKey: 'APP-1', text: 'Login fails' });
  });
});

describe('Switching accounts from ⌘K', () => {
  const account = (key: string, extra: object = {}) => ({
    key,
    name: key,
    host: `${key.toLowerCase()}.atlassian.net`,
    signedIn: true,
    shown: false,
    ...extra,
  });

  it('offers every account but the shown one, a signed-out one to sign in', () => {
    const rows = commandPaletteRows(
      input({
        accounts: [
          account('Northwind', { shown: true }),
          account('Acme'),
          account('Initech', { signedIn: false }),
        ],
        keysFor: (id) => [id],
      }),
    ).filter((row) => row.id.startsWith('palette:account:'));
    expect(rows.map((row) => [row.label, row.keys])).toEqual([
      ['Switch to Acme', ['accounts.switchTo#2']],
      ['Sign in to Initech', []],
    ]);
    expect(rows[0].action).toEqual({
      kind: 'run',
      calls: [{ id: 'accounts.switchTo', params: { account: 'Acme' } }],
    });
  });

  it('offers none with one account', () => {
    const rows = commandPaletteRows(
      input({ accounts: [account('Northwind', { shown: true })] }),
    );
    expect(ids(rows).some((id) => id.startsWith('palette:account:'))).toBe(
      false,
    );
  });
});

describe('playbooks in ⌘K', () => {
  it('offers each playbook on the selected issue', () => {
    const rows = commandPaletteRows(
      input({
        selection: selected,
        playbooks: [{ id: 'start-work', name: 'Start work', steps: [] }],
      }),
    );
    expect(
      rows.find((row) => row.id === 'palette:playbook:start-work')?.label,
    ).toBe('Run “Start work” on APP-1');
  });
});

describe('Go to Release', () => {
  it('offers each upcoming release’s page, across its projects', () => {
    const rows = commandPaletteRows(
      input({
        releases: [
          {
            key: '#4.2',
            name: '4.2',
            date: '2026-11-24',
            projects: ['NW', 'SHIP'],
          },
        ],
      }),
    );
    const row = rows.find((one) => one.id === 'palette:release:#4.2');
    expect(row).toMatchObject({
      label: 'Go to release 4.2',
      action: {
        kind: 'run',
        calls: [{ id: 'releases.open', params: { name: '4.2' } }],
      },
    });
    expect(row?.context).toContain('SHIP');
  });
});

describe('a command for several kinds (Automation)', () => {
  const labels = (rows: { label: string }[]) => rows.map((row) => row.label);

  it('offers each kind’s row only where that kind is handled', () => {
    // On the Rules view: only rules' handlers.
    const rows = commandPaletteRows(
      input({
        canRun: (id, params) =>
          !(params as { kind?: string } | undefined)?.kind ||
          (params as { kind: string }).kind === 'rule',
      }),
    );
    const news = labels(rows).filter((label) => label.startsWith('New '));
    expect(news).toContain('New rule');
    expect(news).not.toContain('New skill');
  });

  it('names its kind on a selection’s row', () => {
    const rows = commandPaletteRows(
      input({
        selection: { kinds: ['skill'], count: 1, issueKeys: [] },
        canRun: (_id, params) =>
          (params as { kind?: string } | undefined)?.kind !== 'rule',
      }),
    );
    expect(labels(rows)).toContain('Duplicate skill');
    expect(labels(rows)).not.toContain('Duplicate rule');
  });
});
